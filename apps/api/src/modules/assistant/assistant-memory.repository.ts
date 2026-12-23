import { and, asc, cosineDistance, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { assistantMemories, assistantMemorySettings } from '../../db/schema/index.ts';
import type { FactNeighbor, FactOperation, StoredFact } from './assistant-memory-facts.rules.ts';
import type { MemoryOperation, StoredMemory } from './assistant-memory.rules.ts';

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];
type DbOrTx = Db | TransactionDb;

const factColumns = {
  id: assistantMemories.id,
  text: assistantMemories.value,
  source: assistantMemories.source,
  status: assistantMemories.status,
  importance: assistantMemories.importance,
  seenCount: assistantMemories.seenCount,
  lastSeenDay: assistantMemories.lastSeenDay,
  lastUsedAt: assistantMemories.lastUsedAt,
  expiresAt: assistantMemories.expiresAt,
  createdAt: assistantMemories.createdAt,
};

type FactRow = Omit<StoredFact, 'importance'> & { importance: number | null };

// `importance` es obligatoria en los `fact` (check de la base); si faltara, se toma la más baja.
const toStoredFact = (row: FactRow): StoredFact => {
  // `ck_assistant_memories_importance` lo hace obligatorio en los `fact`: si falta, hay datos corruptos.
  if (row.importance === null) {
    throw new Error('Dato libre sin importancia: el check de la base debería impedirlo');
  }
  return { ...row, importance: row.importance };
};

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

    // Solo preferencias: los datos libres (`fact`, #328) no tienen clave y los lee su propio método.
    async list(customerId: string): Promise<StoredMemory[]> {
      const rows = await executor
        .select(memoryColumns)
        .from(assistantMemories)
        .where(
          and(
            eq(assistantMemories.customerId, customerId),
            eq(assistantMemories.kind, 'preference'),
          ),
        )
        .orderBy(assistantMemories.createdAt, assistantMemories.id);
      return rows.flatMap(({ key, ...row }) => (key ? [{ ...row, key }] : []));
    },

    /** Datos libres del cliente (`kind = 'fact'`, #328), sin el embedding. */
    async listFacts(customerId: string): Promise<StoredFact[]> {
      const rows = await executor
        .select(factColumns)
        .from(assistantMemories)
        .where(
          and(eq(assistantMemories.customerId, customerId), eq(assistantMemories.kind, 'fact')),
        )
        .orderBy(assistantMemories.createdAt, assistantMemories.id);
      return rows.map(toStoredFact);
    },

    /**
     * Los datos libres vigentes más parecidos a un embedding. Búsqueda exacta (sin índice vectorial)
     * y siempre filtrada por cliente: son pocos por cliente (RN-43).
     */
    async findNearestFacts(params: {
      customerId: string;
      embedding: number[];
      limit: number;
      now: Date;
    }): Promise<FactNeighbor[]> {
      const distance = cosineDistance(assistantMemories.embedding, params.embedding);
      const rows = await executor
        .select({ ...factColumns, distance: distance.mapWith(Number) })
        .from(assistantMemories)
        .where(
          and(
            eq(assistantMemories.customerId, params.customerId),
            eq(assistantMemories.kind, 'fact'),
            gt(assistantMemories.expiresAt, params.now),
          ),
        )
        .orderBy(asc(distance), asc(assistantMemories.id))
        .limit(params.limit);
      return rows.map(({ distance: value, ...row }) => ({
        fact: toStoredFact(row),
        similarity: 1 - value,
      }));
    },

    /**
     * Aplica las operaciones de `planFactWrite`. Los borrados van primero. `embeddings` trae, por
     * `itemIndex`, el embedding de cada dato que se inserta o se reescribe.
     */
    async applyFacts(
      customerId: string,
      operations: readonly FactOperation[],
      embeddings: ReadonlyMap<number, number[]>,
    ): Promise<void> {
      const deleteIds = operations.flatMap((operation) =>
        operation.type === 'delete' ? [operation.id] : [],
      );
      if (deleteIds.length > 0) {
        await executor
          .delete(assistantMemories)
          .where(
            and(
              eq(assistantMemories.customerId, customerId),
              eq(assistantMemories.kind, 'fact'),
              inArray(assistantMemories.id, deleteIds),
            ),
          );
      }
      for (const operation of operations) {
        if (operation.type !== 'update') continue;
        const { text, ...rest } = operation.patch;
        const embedding =
          operation.reembed && operation.itemIndex !== undefined
            ? embeddings.get(operation.itemIndex)
            : undefined;
        if (operation.reembed && !embedding) throw new Error('Falta el embedding del dato libre');
        await executor
          .update(assistantMemories)
          .set({
            ...rest,
            ...(text === undefined ? {} : { value: text }),
            ...(embedding ? { embedding } : {}),
            updatedAt: sql`now()`,
          })
          .where(
            and(
              eq(assistantMemories.id, operation.id),
              eq(assistantMemories.customerId, customerId),
              eq(assistantMemories.kind, 'fact'),
            ),
          );
      }
      for (const operation of operations) {
        if (operation.type !== 'insert') continue;
        const embedding = embeddings.get(operation.itemIndex);
        if (!embedding) throw new Error('Falta el embedding del dato libre');
        const { text, ...rest } = operation.fact;
        await executor.insert(assistantMemories).values({
          ...rest,
          customerId,
          kind: 'fact',
          key: null,
          value: text,
          polarity: 'positive',
          embedding,
        });
      }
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
