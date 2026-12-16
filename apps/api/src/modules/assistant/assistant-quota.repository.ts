import { and, eq, gte, isNotNull, isNull, lt, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { assistantQueries, users } from '../../db/schema/index.ts';
import {
  ASSISTANT_RESERVATION_TTL_MS,
  ASSISTANT_RETENTION_MS,
  type AssistantQueryKind,
  type AssistantQuotaQuery,
} from './assistant-quota.rules.ts';

export type AssistantCompletionOutcome = {
  kind: AssistantQueryKind;
  promptTokens: number;
  completionTokens: number;
};

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

function createAssistantQuotaTransaction(db: TransactionDb) {
  return {
    async lockVerifiedCustomer(customerId: string) {
      const [customer] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, customerId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .for('update');
      return customer !== undefined;
    },

    async purgeExpired(now: Date) {
      await db
        .delete(assistantQueries)
        .where(lt(assistantQueries.createdAt, new Date(now.getTime() - ASSISTANT_RETENTION_MS)));
      await db
        .delete(assistantQueries)
        .where(
          and(
            isNull(assistantQueries.answer),
            lt(assistantQueries.createdAt, new Date(now.getTime() - ASSISTANT_RESERVATION_TTL_MS)),
          ),
        );
    },

    async findRecentQueries(customerId: string, since: Date): Promise<AssistantQuotaQuery[]> {
      return db
        .select({
          createdAt: assistantQueries.createdAt,
          answer: assistantQueries.answer,
          kind: assistantQueries.kind,
          tokens: sql<number>`(${assistantQueries.promptTokens} + ${assistantQueries.completionTokens})::int`,
        })
        .from(assistantQueries)
        .where(
          and(eq(assistantQueries.customerId, customerId), gte(assistantQueries.createdAt, since)),
        );
    },

    // Tokens de todo el servidor desde `since` (tope diario de RN-31).
    async sumTokensSince(since: Date): Promise<number> {
      const [row] = await db
        .select({
          total: sql<number>`COALESCE(SUM(${assistantQueries.promptTokens} + ${assistantQueries.completionTokens}), 0)::int`,
        })
        .from(assistantQueries)
        .where(gte(assistantQueries.createdAt, since));
      return row?.total ?? 0;
    },

    async createReservation(customerId: string, question: string, now: Date) {
      const [reservation] = await db
        .insert(assistantQueries)
        .values({ customerId, question, createdAt: now })
        .returning({ id: assistantQueries.id });
      if (!reservation) throw new Error('No se creó la reserva del asistente');
      return reservation.id;
    },

    async completeReservation(
      customerId: string,
      reservationId: string,
      answer: string,
      toolsUsed: readonly string[],
      outcome: AssistantCompletionOutcome,
    ) {
      const [completed] = await db
        .update(assistantQueries)
        .set({
          answer,
          toolsUsed: [...toolsUsed],
          kind: outcome.kind,
          promptTokens: outcome.promptTokens,
          completionTokens: outcome.completionTokens,
        })
        .where(
          and(
            eq(assistantQueries.id, reservationId),
            eq(assistantQueries.customerId, customerId),
            isNull(assistantQueries.answer),
          ),
        )
        .returning({ id: assistantQueries.id });
      return completed !== undefined;
    },

    async releaseReservation(customerId: string, reservationId: string) {
      const [released] = await db
        .delete(assistantQueries)
        .where(
          and(
            eq(assistantQueries.id, reservationId),
            eq(assistantQueries.customerId, customerId),
            isNull(assistantQueries.answer),
          ),
        )
        .returning({ id: assistantQueries.id });
      return released !== undefined;
    },
  };
}

export type AssistantQuotaTransaction = ReturnType<typeof createAssistantQuotaTransaction>;

export function createAssistantQuotaRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: AssistantQuotaTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createAssistantQuotaTransaction(tx)));
    },
  };
}

export type AssistantQuotaRepository = ReturnType<typeof createAssistantQuotaRepository>;
