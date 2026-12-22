import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { assistantMemories, assistantMemorySettings } from '../../db/schema/index.ts';
import type { MemoryOperation, StoredMemory } from './assistant-memory.rules.ts';

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];
type DbOrTx = Db | TransactionDb;

const memoryColumns = {
  id: assistantMemories.id,
  key: assistantMemories.key,
  value: assistantMemories.value,
  source: assistantMemories.source,
  status: assistantMemories.status,
  confidence: assistantMemories.confidence,
  seenCount: assistantMemories.seenCount,
  lastSeenDay: assistantMemories.lastSeenDay,
  lastUsedAt: assistantMemories.lastUsedAt,
  expiresAt: assistantMemories.expiresAt,
  createdAt: assistantMemories.createdAt,
};

function createQueries(executor: DbOrTx) {
  return {
    async isEnabled(customerId: string): Promise<boolean> {
      const [row] = await executor
        .select({ enabled: assistantMemorySettings.enabled })
        .from(assistantMemorySettings)
        .where(eq(assistantMemorySettings.customerId, customerId));
      return row?.enabled ?? false;
    },

    /** Bloquea la fila del consentimiento: apagar y escribir no se pisan (RN-43). */
    async isEnabledForUpdate(customerId: string): Promise<boolean> {
      const [row] = await executor
        .select({ enabled: assistantMemorySettings.enabled })
        .from(assistantMemorySettings)
        .where(eq(assistantMemorySettings.customerId, customerId))
        .for('update');
      return row?.enabled ?? false;
    },

    async saveSettings(customerId: string, enabled: boolean, now: Date): Promise<void> {
      await executor
        .insert(assistantMemorySettings)
        .values({ customerId, enabled, consentedAt: enabled ? now : null, updatedAt: now })
        .onConflictDoUpdate({
          target: assistantMemorySettings.customerId,
          set: {
            enabled,
            // Se conserva el momento del consentimiento original mientras siga activada.
            consentedAt: enabled
              ? sql`COALESCE(CASE WHEN ${assistantMemorySettings.enabled} THEN ${assistantMemorySettings.consentedAt} END, ${now.toISOString()}::timestamptz)`
              : null,
            updatedAt: now,
          },
        });
    },

    list(customerId: string): Promise<StoredMemory[]> {
      return executor
        .select(memoryColumns)
        .from(assistantMemories)
        .where(eq(assistantMemories.customerId, customerId))
        .orderBy(assistantMemories.createdAt, assistantMemories.id);
    },

    async deleteOne(customerId: string, memoryId: string): Promise<boolean> {
      const deleted = await executor
        .delete(assistantMemories)
        .where(
          and(eq(assistantMemories.id, memoryId), eq(assistantMemories.customerId, customerId)),
        )
        .returning({ id: assistantMemories.id });
      return deleted.length > 0;
    },

    async deleteAll(customerId: string): Promise<void> {
      await executor.delete(assistantMemories).where(eq(assistantMemories.customerId, customerId));
    },

    /** Aplica las operaciones de `planMemoryWrite`. Los borrados van primero (índices únicos). */
    async apply(customerId: string, operations: readonly MemoryOperation[]): Promise<void> {
      const deleteIds = operations.flatMap((operation) =>
        operation.type === 'delete' ? [operation.id] : [],
      );
      if (deleteIds.length > 0) {
        await executor
          .delete(assistantMemories)
          .where(
            and(
              eq(assistantMemories.customerId, customerId),
              inArray(assistantMemories.id, deleteIds),
            ),
          );
      }
      for (const operation of operations) {
        if (operation.type !== 'update') continue;
        await executor
          .update(assistantMemories)
          .set({ ...operation.patch, updatedAt: sql`now()` })
          .where(
            and(
              eq(assistantMemories.id, operation.id),
              eq(assistantMemories.customerId, customerId),
            ),
          );
      }
      for (const operation of operations) {
        if (operation.type !== 'insert') continue;
        await executor.insert(assistantMemories).values({
          customerId,
          kind: 'preference',
          polarity: 'positive',
          ...operation.memory,
        });
      }
    },
  };
}

export type AssistantMemoryTransaction = ReturnType<typeof createQueries>;

/** Único lugar que usa Drizzle sobre `assistant_memories` y `assistant_memory_settings` (RN-43). */
export function createAssistantMemoryRepository(db: Db) {
  return {
    ...createQueries(db),
    transaction<T>(operation: (tx: AssistantMemoryTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createQueries(tx)));
    },
  };
}

export type AssistantMemoryRepository = ReturnType<typeof createAssistantMemoryRepository>;
