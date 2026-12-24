import type { AssistantQuerySpec } from '@cartio/shared';
import type { Logger } from 'pino';
import {
  PLAN_CACHE_MAX_ENTRIES,
  PLAN_CACHE_NEAREST_LIMIT,
  PLAN_CACHE_PROMPT_VERSION,
  PLAN_CACHE_SIMILARITY_THRESHOLD,
  PLAN_CACHE_TTL_DAYS,
  isPlanCacheReadEligible,
  isPlanCacheWriteEligible,
  normalizePlanCacheQuestion,
  parseCachedPlan,
  planCacheCutoff,
  selectSemanticCacheHit,
  type PlanCacheEligibilityContext,
} from './assistant-plan-cache.rules.ts';
import type { AssistantPlanCacheRepository } from './assistant-plan-cache.repository.ts';

export type PlanCacheLookupResult =
  | { status: 'hit'; match: 'exact' | 'semantic'; plan: AssistantQuerySpec; similarity: number }
  | { status: 'miss'; embedding?: number[] }
  | { status: 'bypass' }
  | { status: 'error' };

type AssistantPlanCacheServiceDeps = {
  repository: Pick<
    AssistantPlanCacheRepository,
    'findExact' | 'findNearest' | 'recordHit' | 'transaction'
  >;
  embedQuery: (text: string) => Promise<number[]>;
  logger: Pick<Logger, 'warn'>;
  promptVersion?: string;
  similarityThreshold?: number;
  maxEntries?: number;
  ttlDays?: number;
  now?: () => Date;
};

async function recordHitBestEffort(
  repository: AssistantPlanCacheServiceDeps['repository'],
  logger: AssistantPlanCacheServiceDeps['logger'],
  id: string,
  now: Date,
): Promise<void> {
  try {
    await repository.recordHit(id, now);
  } catch (error) {
    logger.warn(
      {
        event: 'assistant.plan_cache_failed',
        phase: 'record_hit',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'No se pudo registrar el acierto del caché de planes',
    );
  }
}

export function createAssistantPlanCacheService({
  repository,
  embedQuery,
  logger,
  promptVersion = PLAN_CACHE_PROMPT_VERSION,
  similarityThreshold = PLAN_CACHE_SIMILARITY_THRESHOLD,
  maxEntries = PLAN_CACHE_MAX_ENTRIES,
  ttlDays = PLAN_CACHE_TTL_DAYS,
  now = () => new Date(),
}: AssistantPlanCacheServiceDeps) {
  return {
    async lookup(ctx: PlanCacheEligibilityContext): Promise<PlanCacheLookupResult> {
      // RN-42, RN-45: solo se consulta el caché en preguntas independientes ya anonimizadas.
      if (!isPlanCacheReadEligible(ctx)) return { status: 'bypass' };

      const questionNormalized = normalizePlanCacheQuestion(ctx.question);
      const current = now();
      const cutoff = planCacheCutoff(current, ttlDays);

      try {
        // Paso 1 (RN-45): coincidencia exacta del texto normalizado sin costo de embedding.
        const exact = await repository.findExact({ questionNormalized, promptVersion, cutoff });
        if (exact) {
          const plan = parseCachedPlan(exact.spec);
          if (plan) {
            await recordHitBestEffort(repository, logger, exact.id, current);
            return { status: 'hit', match: 'exact', plan, similarity: 1 };
          }
        }

        // Paso 2 (RN-45): búsqueda semántica en pgvector con embedding calculado fuera de transacción.
        const embedding = await embedQuery(questionNormalized);
        const candidates = await repository.findNearest({
          embedding,
          promptVersion,
          cutoff,
          limit: PLAN_CACHE_NEAREST_LIMIT,
        });
        const match = selectSemanticCacheHit(questionNormalized, candidates, similarityThreshold);
        if (match) {
          await recordHitBestEffort(repository, logger, match.id, current);
          return {
            status: 'hit',
            match: 'semantic',
            plan: match.plan,
            similarity: match.similarity,
          };
        }

        return { status: 'miss', embedding };
      } catch (error) {
        // RN-42: no se loguea texto libre de la pregunta, solo el nombre del error.
        logger.warn(
          {
            event: 'assistant.plan_cache_failed',
            phase: 'lookup',
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
          'Falló la lectura del caché de planes',
        );
        return { status: 'error' };
      }
    },

    async store(
      ctx: PlanCacheEligibilityContext,
      plan: AssistantQuerySpec,
      precomputedEmbedding?: number[],
    ): Promise<void> {
      // RN-30, RN-42, RN-45: solo se guarda el plan validado sin repregunta ni datos personales.
      if (!isPlanCacheWriteEligible(ctx, plan)) return;

      const questionNormalized = normalizePlanCacheQuestion(ctx.question);
      const current = now();
      const cutoff = planCacheCutoff(current, ttlDays);

      try {
        const embedding = precomputedEmbedding ?? (await embedQuery(questionNormalized));
        // Limpieza sin cron (D11): la escritura y la poda corren en una única transacción.
        await repository.transaction(async (tx) => {
          await tx.upsert({
            questionNormalized,
            embedding,
            spec: plan,
            promptVersion,
            now: current,
          });
          await tx.deleteObsolete({ promptVersion, cutoff });
          await tx.pruneToMaxEntries(maxEntries);
        });
      } catch (error) {
        logger.warn(
          {
            event: 'assistant.plan_cache_failed',
            phase: 'store',
            errorName: error instanceof Error ? error.name : 'UnknownError',
          },
          'No se pudo guardar el plan en el caché',
        );
      }
    },
  };
}

export type AssistantPlanCacheService = ReturnType<typeof createAssistantPlanCacheService>;
