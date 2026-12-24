// Armado del asistente para el eval de cobertura (#330). Es lo mismo que `assistant.eval.ts` (mismo
// bucle, mismas herramientas, misma presentación que la API, sin HTTP ni cuota), detrás de una
// interfaz `AssistantRunner`: cuando el bucle pase a AI SDK (#323) o a la cadena de proveedores
// (#324), cambia la implementación y no el eval.
//
// `assistant.eval.ts` todavía tiene su propia copia: se puede apoyar en este archivo cuando haya
// Docker para comprobarlo (este ticket no pudo correrlo).
import type {
  AssistantQuerySpec,
  AssistantRecommendationCard,
  MerchantLocation,
} from '@cartio/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../../../src/db/client.ts';
import { menuItems, reviews } from '../../../src/db/schema/index.ts';
import { runSeed } from '../../../src/db/seed/run-seed.ts';
import { createAssistantCatalogRepository } from '../../../src/modules/assistant/assistant-catalog.repository.ts';
import { createAssistantCatalogService } from '../../../src/modules/assistant/assistant-catalog.service.ts';
import { passageEmbedder } from '../../../src/modules/assistant/assistant-embeddings.ts';
import { createAssistantEntityLinkingRepository } from '../../../src/modules/assistant/assistant-entity-linking.repository.ts';
import {
  createAssistantModels,
  type AssistantModels,
} from '../../../src/modules/assistant/assistant-model.ts';
import { APICallError, wrapLanguageModel } from 'ai';
import { createAssistantLoopService } from '../../../src/modules/assistant/assistant-loop.service.ts';
import { createAssistantQueryUnderstandingService } from '../../../src/modules/assistant/assistant-query-understanding.service.ts';
import { buildAssistantPresentation } from '../../../src/modules/assistant/assistant-response.service.ts';
import { createAssistantSearchService } from '../../../src/modules/assistant/assistant-search.service.ts';
import {
  createAssistantTools,
  type AssistantToolExecution,
} from '../../../src/modules/assistant/assistant-tools.ts';
import { createMenuAssistantRepository } from '../../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../../src/modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from '../../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../../src/modules/merchants/merchants-assistant.service.ts';
import { createRedemptionsAssistantRepository } from '../../../src/modules/redemptions/redemptions-assistant.repository.ts';
import { createMerchantFavoritesRepository } from '../../../src/modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesService } from '../../../src/modules/merchants/merchants-favorites.service.ts';
import { createRedemptionsAssistantService } from '../../../src/modules/redemptions/redemptions-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../../src/modules/reviews/reviews-assistant.service.ts';
import type { CoverageConversation } from './types.ts';

// Domingo 15:00 en Argentina: "abierto ahora" se evalúa a esta hora, no a la del reloj real.
export const EVAL_NOW = new Date('2026-12-13T15:00:00-03:00');

export type RunnerOutcome = 'recommend' | 'abstain' | 'clarify' | 'error';

/** Lo que el runner necesita de una pregunta. */
export type RunnerQuestion = {
  id: string;
  question: string;
  conversation?: CoverageConversation | undefined;
  userLocation?: MerchantLocation | undefined;
  /** El cliente de la sesión (#334): como en producción, las herramientas personales leen solo sus datos. */
  customerId?: string | undefined;
};

export type RunnerResult = {
  outcome: RunnerOutcome;
  cards: AssistantRecommendationCard[];
  querySpec?: AssistantQuerySpec | undefined;
  /** Dimensión de la repregunta, si repreguntó (#333). */
  clarificationDimension?: string | undefined;
  /** Restricciones que el servidor sacó para encontrar algo (#333). */
  relaxed?: readonly string[] | undefined;
  errorReason?: string | undefined;
  retryAfterSeconds?: number | undefined;
  firstStatusMs: number | undefined;
  totalMs: number;
  /** Llamadas al modelo de esta pregunta. */
  modelCalls: number;
  tokens: number;
  toolsUsed: string[];
  /** Veces que se reintentó por el límite del proveedor; los tiempos son los del último intento. */
  retries: number;
  /** Qué planificó, qué devolvió cada herramienta y qué respondió el modelo: sirve para entender un fallo. */
  diagnosis: string;
};

export type AssistantRunner = {
  ask(question: RunnerQuestion): Promise<RunnerResult>;
};

export type RunnerOptions = {
  apiKey: string;
  baseURL: string;
  model: string;
  fallbackModel: string;
};

const MAX_RATE_LIMIT_RETRIES = 5;
// Desde el segundo reintento se espera la ventana por minuto completa (#360).
const MIN_REPEATED_WAIT_SECONDS = 60;
const DEFAULT_RETRY_AFTER_SECONDS = 60;
const MAX_RETRY_AFTER_SECONDS = 120;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Carga el seed de demo y calcula los embeddings con el modelo local, como `assistant.eval.ts`. */
export async function prepareEvalDatabase(db: Db): Promise<void> {
  await runSeed(db, {
    now: EVAL_NOW,
    passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' },
  });
  await passageEmbedder.preload();
  const items = await db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      description: menuItems.description,
      tags: menuItems.tags,
    })
    .from(menuItems);
  for (const item of items) {
    const embedding = await passageEmbedder.embedMenuItem(item);
    await db.update(menuItems).set({ embedding }).where(eq(menuItems.id, item.id));
  }
  const published = await db
    .select({ id: reviews.id, title: reviews.title, body: reviews.body })
    .from(reviews);
  for (const review of published) {
    const embedding = await passageEmbedder.embedReview(review);
    await db.update(reviews).set({ embedding }).where(eq(reviews.id, review.id));
  }
}

function resultNames(result: unknown): string {
  if (typeof result !== 'object' || result === null || !('results' in result)) return '';
  const names = (result.results as ReadonlyArray<{ name?: string }>)
    .slice(0, 5)
    .map((item) => item.name ?? '?');
  return names.length > 0 ? ` [${names.join(' | ')}]` : '';
}

function resultCountForDiagnosis(execution: AssistantToolExecution & { ok: true }): number {
  if ('results' in execution.result) return execution.result.results.length;
  if ('merchants' in execution.result) return execution.result.merchants.length;
  if ('matches' in execution.result) return execution.result.matches.length;
  if ('vocabulary' in execution.result) return 1;
  return execution.result.result ? 1 : 0;
}

/** Las herramientas reales del asistente sobre la base de pruebas, compartidas por los runners. */
export function createEvalTools(db: Db) {
  const menu = createMenuAssistantService({
    repository: createMenuAssistantRepository(db),
    embedQuery: (text) => passageEmbedder.embedQuery(text),
  });
  const merchants = createMerchantAssistantService({
    repository: createMerchantAssistantRepository(db),
    now: () => EVAL_NOW,
  });
  const opinions = createReviewsAssistantService({
    repository: createReviewsAssistantRepository(db),
    embedQuery: (text) => passageEmbedder.embedQuery(text),
  });
  const redemptions = createRedemptionsAssistantService({
    repository: createRedemptionsAssistantRepository(db),
  });
  const catalog = createAssistantCatalogService({
    repository: createAssistantCatalogRepository(db),
  });
  // Las mismas herramientas de búsqueda que el servidor: cruza filtros y respeta el orden (#276, #332).
  // Solo se leen los ids de favoritos del cliente de la sesión (#334); sin sesión no se consulta.
  const favorites = createMerchantFavoritesService({
    repository: createMerchantFavoritesRepository(db),
    storage: { publicUrl: (path: string) => path },
  });
  const search = createAssistantSearchService({
    menu,
    merchants,
    reviews: opinions,
    redemptions,
    favorites,
    catalog,
  });
  return createAssistantTools(search);
}

/** Cuenta las llamadas al proveedor (primario y respaldo) para el reporte del eval. */
export function countModelCalls(models: AssistantModels, onCall: () => void): AssistantModels {
  const wrap = (model: AssistantModels['primary']) =>
    wrapLanguageModel({
      model,
      middleware: {
        specificationVersion: 'v4',
        wrapGenerate: ({ doGenerate }) => {
          onCall();
          return doGenerate();
        },
      },
    }) as AssistantModels['primary'];
  return { primary: wrap(models.primary), fallback: wrap(models.fallback) };
}

export function createGroqRunner(db: Db, options: RunnerOptions): AssistantRunner {
  const tools = createEvalTools(db);

  const groq = createAssistantModels({
    LLM_API_KEY: options.apiKey,
    LLM_BASE_URL: options.baseURL,
    LLM_MODEL: options.model,
    LLM_FALLBACK_MODEL: options.fallbackModel,
  });
  if (!groq) throw new Error('Falta LLM_API_KEY');
  let calls = 0;
  const understanding = createAssistantQueryUnderstandingService({
    catalog: createAssistantCatalogService({
      repository: createAssistantCatalogRepository(db),
    }),
    repository: createAssistantEntityLinkingRepository(db),
    logger: { info: () => {}, warn: () => {} },
  });
  const loop = createAssistantLoopService({
    models: countModelCalls(groq, () => {
      calls += 1;
    }),
    understanding,
    tools,
  });

  async function attempt(question: RunnerQuestion): Promise<RunnerResult> {
    calls = 0;
    const startedAt = performance.now();
    let firstStatusMs: number | undefined;
    const base = { modelCalls: 0, tokens: 0, toolsUsed: [] as string[], retries: 0, diagnosis: '' };
    try {
      const { allowClarification, ...request } = question.conversation ?? {};
      const run = await loop.run(
        {
          question: question.question,
          ...request,
          ...(question.userLocation && { location: question.userLocation }),
        },
        undefined,
        () => {
          firstStatusMs ??= performance.now() - startedAt;
        },
        { allowClarification, customerId: question.customerId },
      );
      const presentation = buildAssistantPresentation({
        question: question.question,
        answer: run.answer,
        toolResults: run.toolResults,
        plan: run.plan,
        clarification: run.clarification,
        relaxed: run.relaxed,
      });
      const outcome: RunnerOutcome =
        presentation.event === 'reply'
          ? 'recommend'
          : presentation.event === 'clarification'
            ? 'clarify'
            : 'abstain';
      return {
        ...base,
        outcome,
        cards: presentation.event === 'reply' ? presentation.data.recommendations : [],
        querySpec: run.plan,
        ...(presentation.event === 'clarification' && {
          clarificationDimension: presentation.data.dimension,
        }),
        ...(presentation.event === 'reply' &&
          presentation.data.relaxed && { relaxed: presentation.data.relaxed }),
        firstStatusMs,
        totalMs: performance.now() - startedAt,
        modelCalls: calls,
        tokens: run.usage.promptTokens + run.usage.completionTokens,
        toolsUsed: run.toolsUsed,
        diagnosis: [
          `plan=${JSON.stringify(run.plan ?? null)}`,
          `answerable=${run.answer.answerable}`,
          `recomendaciones del modelo=${run.answer.recommendations.length}`,
          `citas inválidas=${presentation.invalidCitations}`,
          `respuesta del servidor=${presentation.event === 'reply' && presentation.answeredByServer === true}`,
          `herramientas: ${
            run.toolResults
              .map((execution) =>
                execution.ok
                  ? `${execution.tool}=${resultCountForDiagnosis(execution)}${resultNames(execution.result)}`
                  : `error:${execution.error}`,
              )
              .join(', ') || 'ninguna'
          }`,
        ].join(' · '),
      };
    } catch (error) {
      return {
        ...base,
        outcome: 'error',
        errorReason:
          error instanceof Error && 'reason' in error
            ? String((error as { reason: unknown }).reason)
            : error instanceof Error
              ? error.name
              : 'unknown',
        retryAfterSeconds:
          error instanceof Error && 'retryAfterSeconds' in error
            ? (error as { retryAfterSeconds?: number }).retryAfterSeconds
            : undefined,
        cards: [],
        firstStatusMs,
        totalMs: performance.now() - startedAt,
        modelCalls: calls,
        diagnosis: providerFailureDiagnosis(error),
      };
    }
  }

  return {
    // Reintenta solo cuando el proveedor responde 429: es el límite de la evaluación, no del asistente.
    async ask(question) {
      let result = await attempt(question);
      for (let retry = 1; retry <= MAX_RATE_LIMIT_RETRIES; retry += 1) {
        if (result.errorReason !== 'provider_rate_limited') break;
        const waitSeconds = rateLimitWaitSeconds(retry, result.retryAfterSeconds);
        if (waitSeconds === undefined) break;
        console.log(
          `${question.id}: límite del proveedor, espero ${waitSeconds} s (reintento ${retry})`,
        );
        await sleep(waitSeconds * 1000);
        result = { ...(await attempt(question)), retries: retry };
      }
      return result;
    },
  };
}

/**
 * Cuánto esperar antes del reintento `retry` (desde 1) de un 429, o `undefined` si conviene cortar la
 * corrida: un `retry-after` largo es la cuota diaria y esperar no sirve. Un `retry-after` corto es el
 * límite por minuto; si ya se reintentó una vez, se espera la ventana completa para no volver a chocar.
 */
export function rateLimitWaitSeconds(
  retry: number,
  retryAfterSeconds: number | undefined,
): number | undefined {
  if (retry > MAX_RATE_LIMIT_RETRIES) return undefined;
  if ((retryAfterSeconds ?? 0) > MAX_RETRY_AFTER_SECONDS) return undefined;
  const wait = Math.min(retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS, MAX_RETRY_AFTER_SECONDS);
  return retry >= 2 ? Math.max(wait, MIN_REPEATED_WAIT_SECONDS) : wait;
}

/**
 * Estado HTTP y código de error del proveedor detrás de un error del asistente, para distinguir una
 * clave inválida (401), un modelo inexistente (404) o un rechazo de la llamada (400). Solo el código del
 * cuerpo de la respuesta, nunca el pedido ni la clave.
 */
export function providerFailureDiagnosis(error: unknown): string {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (typeof current === 'object' && current !== null && !seen.has(current)) {
    seen.add(current);
    if (APICallError.isInstance(current)) {
      let code: string | undefined;
      try {
        const body: unknown = JSON.parse(current.responseBody ?? '');
        const inner =
          typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
        if (typeof inner === 'object' && inner !== null) {
          const value =
            ('code' in inner && inner.code) || ('type' in inner && inner.type) || undefined;
          code = typeof value === 'string' ? value : undefined;
        }
      } catch {
        code = undefined;
      }
      return `proveedor: HTTP ${current.statusCode ?? 'sin respuesta'}${code ? ` · ${code}` : ''}`;
    }
    const next = current as { cause?: unknown; lastError?: unknown; errors?: unknown[] };
    current = next.cause ?? next.lastError ?? next.errors?.at(-1);
  }
  return 'proveedor: sin detalle HTTP';
}
