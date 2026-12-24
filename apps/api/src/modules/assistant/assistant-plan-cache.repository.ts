import { and, asc, cosineDistance, desc, eq, gte, lt, ne, notInArray, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { assistantPlanCache } from '../../db/schema/index.ts';
import type { PlanCacheSemanticCandidate } from './assistant-plan-cache.rules.ts';

export type ExactPlanCacheRecord = {
  id: string;
  questionNormalized: string;
  spec: unknown;
  hits: number;
};

export type UpsertPlanCacheInput = {
  questionNormalized: string;
  embedding: number[];
  spec: unknown;
  promptVersion: string;
  now: Date;
};

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];
type DbOrTx = Db | TransactionDb;

function createQueries(executor: DbOrTx) {
  return {
    async findExact(params: {
      questionNormalized: string;
      promptVersion: string;
      cutoff: Date;
    }): Promise<ExactPlanCacheRecord | undefined> {
      const [row] = await executor
        .select({
          id: assistantPlanCache.id,
          questionNormalized: assistantPlanCache.questionNormalized,
          spec: assistantPlanCache.spec,
          hits: assistantPlanCache.hits,
        })
        .from(assistantPlanCache)
        .where(
          and(
            eq(assistantPlanCache.questionNormalized, params.questionNormalized),
            eq(assistantPlanCache.promptVersion, params.promptVersion),
            gte(assistantPlanCache.lastUsedAt, params.cutoff),
          ),
        )
        .limit(1);
      return row;
    },

    async findNearest(params: {
      embedding: number[];
      promptVersion: string;
      cutoff: Date;
      limit: number;
    }): Promise<PlanCacheSemanticCandidate[]> {
      const distance = cosineDistance(assistantPlanCache.embedding, params.embedding);
      return executor
        .select({
          id: assistantPlanCache.id,
          questionNormalized: assistantPlanCache.questionNormalized,
          spec: assistantPlanCache.spec,
          cosineDistance: distance.mapWith(Number),
        })
        .from(assistantPlanCache)
        .where(
          and(
            eq(assistantPlanCache.promptVersion, params.promptVersion),
            gte(assistantPlanCache.lastUsedAt, params.cutoff),
          ),
        )
        .orderBy(asc(distance))
        .limit(params.limit);
    },

    async recordHit(id: string, now: Date): Promise<void> {
      await executor
        .update(assistantPlanCache)
        .set({
          hits: sql`${assistantPlanCache.hits} + 1`,
          lastUsedAt: sql`GREATEST(${assistantPlanCache.lastUsedAt}, ${now})`,
        })
        .where(eq(assistantPlanCache.id, id));
    },

    async upsert({
      questionNormalized,
      embedding,
      spec,
      promptVersion,
      now,
    }: UpsertPlanCacheInput): Promise<void> {
      await executor
        .insert(assistantPlanCache)
        .values({
          questionNormalized,
          embedding,
          spec,
          promptVersion,
          hits: 0,
          createdAt: now,
          lastUsedAt: now,
        })
        .onConflictDoUpdate({
          target: assistantPlanCache.questionNormalized,
          set: {
            embedding: sql`excluded.embedding`,
            spec: sql`excluded.spec`,
            promptVersion: sql`excluded.prompt_version`,
            hits: sql`CASE WHEN ${assistantPlanCache.promptVersion} = excluded.prompt_version THEN ${assistantPlanCache.hits} ELSE 0 END`,
            createdAt: sql`CASE WHEN ${assistantPlanCache.promptVersion} = excluded.prompt_version THEN ${assistantPlanCache.createdAt} ELSE excluded.created_at END`,
            lastUsedAt: sql`GREATEST(${assistantPlanCache.lastUsedAt}, excluded.last_used_at)`,
          },
        });
    },

    async deleteObsolete(params: { promptVersion: string; cutoff: Date }): Promise<void> {
      await executor
        .delete(assistantPlanCache)
        .where(
          or(
            ne(assistantPlanCache.promptVersion, params.promptVersion),
            lt(assistantPlanCache.lastUsedAt, params.cutoff),
          ),
        );
    },

    async pruneToMaxEntries(maxEntries: number): Promise<void> {
      if (maxEntries <= 0) {
        await executor.delete(assistantPlanCache);
        return;
      }

      const keep = executor
        .select({ id: assistantPlanCache.id })
        .from(assistantPlanCache)
        .orderBy(
          desc(assistantPlanCache.lastUsedAt),
          desc(assistantPlanCache.hits),
          asc(assistantPlanCache.id),
        )
        .limit(maxEntries);

      await executor.delete(assistantPlanCache).where(notInArray(assistantPlanCache.id, keep));
    },
  };
}

export type AssistantPlanCacheTransaction = ReturnType<typeof createQueries>;

/**
 * Repositorio de `assistant_plan_cache` sobre PostgreSQL + pgvector (`RN-45`, `#326`).
 * Expone `transaction()` para que el servicio coordine escritura y poda sin cron (D11).
 */
export function createAssistantPlanCacheRepository(db: Db) {
  return {
    ...createQueries(db),
    transaction<T>(operation: (tx: AssistantPlanCacheTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createQueries(tx)));
    },
  };
}

export type AssistantPlanCacheRepository = ReturnType<typeof createAssistantPlanCacheRepository>;
