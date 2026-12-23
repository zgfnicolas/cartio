// Evaluación del asistente completo (#103, hecho dentro de #276). Es la evaluación de regresión del
// asistente actual; la medida del spec 19 (AI SDK, 251 preguntas con oráculo) es `npm run eval:coverage`. No corre en el CI: levanta
// PostgreSQL con Testcontainers, carga el seed de demo, calcula los embeddings con el modelo local
// y hace cada pregunta contra Groq real, con el mismo bucle, las mismas herramientas y la misma
// presentación que la API (sin HTTP ni cuota). Mide exactitud, abstenciones correctas, tiempos y
// llamadas. El modelo no es determinista: no hay pisos de regresión, se anota la línea de base.
//
// Uso (PowerShell, la clave se pide sin escribirla en el comando ni en un archivo):
//   $env:LLM_API_KEY = Read-Host "Clave de Groq"
//   npm run eval:assistant -w apps/api
//   Remove-Item Env:LLM_API_KEY
// Variables opcionales: EVAL_ONLY (ids o tipos separados por coma, p. ej. "c01,typo"),
// EVAL_PAUSE_MS (pausa entre preguntas, 8000 por defecto, por el límite de la capa gratuita),
// EVAL_FACTS=off (los casos de datos libres corren sin ellos: línea de base de solo preferencias; con
// "on", por defecto, los datos libres se le pasan al plan, #328),
// LLM_BASE_URL, LLM_MODEL y LLM_FALLBACK_MODEL (los mismos valores por defecto que la API).
import type { AssistantRecommendationCard } from '@cartio/shared';
import { afterAll, beforeAll, describe, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { runSeed } from '../../src/db/seed/run-seed.ts';
import { menuItems, reviews } from '../../src/db/schema/index.ts';
import { eq } from 'drizzle-orm';
import { createAssistantModels } from '../../src/modules/assistant/assistant-model.ts';
import { countModelCalls } from './assistant-coverage/harness.ts';
import { passageEmbedder } from '../../src/modules/assistant/assistant-embeddings.ts';
import { createAssistantLoopService } from '../../src/modules/assistant/assistant-loop.service.ts';
import type { StoredMemory } from '../../src/modules/assistant/assistant-memory.rules.ts';
import { buildAssistantPresentation } from '../../src/modules/assistant/assistant-response.service.ts';
import { createAssistantSearchService } from '../../src/modules/assistant/assistant-search.service.ts';
import {
  createAssistantTools,
  type AssistantToolExecution,
} from '../../src/modules/assistant/assistant-tools.ts';
import { createAssistantCatalogRepository } from '../../src/modules/assistant/assistant-catalog.repository.ts';
import { createAssistantCatalogService } from '../../src/modules/assistant/assistant-catalog.service.ts';
import { createMenuAssistantRepository } from '../../src/modules/menu/menu-assistant.repository.ts';
import { createMenuAssistantService } from '../../src/modules/menu/menu-assistant.service.ts';
import { createMerchantAssistantRepository } from '../../src/modules/merchants/merchants-assistant.repository.ts';
import { createMerchantAssistantService } from '../../src/modules/merchants/merchants-assistant.service.ts';
import { createRedemptionsAssistantRepository } from '../../src/modules/redemptions/redemptions-assistant.repository.ts';
import { createMerchantFavoritesRepository } from '../../src/modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesService } from '../../src/modules/merchants/merchants-favorites.service.ts';
import { createRedemptionsAssistantService } from '../../src/modules/redemptions/redemptions-assistant.service.ts';
import { createReviewsAssistantRepository } from '../../src/modules/reviews/reviews-assistant.repository.ts';
import { createReviewsAssistantService } from '../../src/modules/reviews/reviews-assistant.service.ts';
import {
  assistantQuestions,
  TYPE_LABEL,
  type AssistantConstraints,
  type AssistantQuestion,
  type AssistantQuestionKind,
} from './assistant-questions.ts';
import { normalizeForEval } from './search-queries.ts';

// Domingo 15:00 en Argentina: "abierto ahora" se evalúa a esta hora, no a la del reloj real.
const NOW = new Date('2026-12-13T15:00:00-03:00');
const apiKey = process.env['LLM_API_KEY']?.trim();
const baseURL = process.env['LLM_BASE_URL']?.trim() || 'https://api.groq.com/openai/v1';
const model = process.env['LLM_MODEL']?.trim() || 'openai/gpt-oss-120b';
const fallbackModel = process.env['LLM_FALLBACK_MODEL']?.trim() || 'openai/gpt-oss-20b';
const pauseMs = Number(process.env['EVAL_PAUSE_MS'] ?? 8_000);
// Tokens por minuto de la capa gratuita de Groq para el modelo (gpt-oss-120b: 8000). Después de cada
// pregunta se espera lo que haga falta para no pasarlo; con un 429 se espera el `retry-after`.
const tokensPerMinute = Number(process.env['EVAL_TPM'] ?? 6_000);
const MAX_RATE_LIMIT_RETRIES = 3;
const DEFAULT_RETRY_AFTER_SECONDS = 60;
const MAX_RETRY_AFTER_SECONDS = 120;
const withFacts = (process.env['EVAL_FACTS'] ?? 'on').trim().toLowerCase() !== 'off';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const only = (process.env['EVAL_ONLY'] ?? '')
  .split(',')
  .map((part) => part.trim())
  .filter((part) => part !== '');

const selected = assistantQuestions.filter(
  (question) => only.length === 0 || only.includes(question.id) || only.includes(question.kind),
);

type Outcome = 'recommend' | 'abstain' | 'clarify' | 'error';

type QuestionResult = {
  question: AssistantQuestion;
  outcome: Outcome;
  errorReason?: string;
  retryAfterSeconds?: number | undefined;
  cards: AssistantRecommendationCard[];
  correct: boolean;
  constraintsOk: boolean;
  firstStatusMs: number | undefined;
  totalMs: number;
  groqCalls: number;
  tokens: number;
  /** Datos libres que el plan dijo haber usado y candidatos nuevos que propuso (#328). */
  factsUsed?: number;
  factCandidates?: number;
  toolsUsed: string[];
  /** Veces que se reintentó por el límite de Groq; los tiempos son los del último intento. */
  retries: number;
  /** Qué devolvió cada herramienta y qué respondió el modelo; sirve para entender un fallo. */
  diagnosis: string;
};

const db = createDb(inject('databaseUrl'));

beforeAll(async () => {
  await runSeed(db, { now: NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } });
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
}, 900_000);

afterAll(async () => {
  await db.$client.end();
});

/** Lo que un lector ve en la tarjeta, para compararlo con lo esperado. */
function cardText(card: AssistantRecommendationCard): string {
  return normalizeForEval(
    [
      card.name,
      card.typeSlug ? TYPE_LABEL[card.typeSlug] : '',
      card.menuItem?.name ?? '',
      card.menuItem?.description ?? '',
      card.menuItem?.categoryName ?? '',
    ].join(' '),
  );
}

function meetsConstraints(
  cards: readonly AssistantRecommendationCard[],
  constraints: AssistantConstraints | undefined,
): boolean {
  if (!constraints) return true;
  return (
    cards.every(
      (card) =>
        (constraints.maxPriceCents === undefined ||
          card.menuItem === undefined ||
          card.menuItem.priceCents <= constraints.maxPriceCents) &&
        (constraints.openNow === undefined || card.openNow === constraints.openNow) &&
        (constraints.type === undefined || card.typeSlug === constraints.type),
    ) &&
    (constraints.sortedByPrice !== true || isSortedByPrice(cards))
  );
}

function isSortedByPrice(cards: readonly AssistantRecommendationCard[]): boolean {
  const prices = cards.flatMap((card) => (card.menuItem ? [card.menuItem.priceCents] : []));
  return prices.every((price, index) => index === 0 || (prices[index - 1] ?? 0) <= price);
}

// Qué platos o comercios devolvió la herramienta: sirve para entender por qué el modelo se abstuvo.
function resultNames(execution: AssistantToolExecution & { ok: true }): string {
  if (!('results' in execution.result)) return '';
  const names = (execution.result.results as ReadonlyArray<{ name?: string }>)
    .slice(0, 5)
    .map((result) => result.name ?? '?');
  return names.length > 0 ? ` [${names.join(' | ')}]` : '';
}

function setupAssistant() {
  const menu = createMenuAssistantService({
    repository: createMenuAssistantRepository(db),
    embedQuery: (text) => passageEmbedder.embedQuery(text),
  });
  const merchants = createMerchantAssistantService({
    repository: createMerchantAssistantRepository(db),
    now: () => NOW,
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
  const tools = createAssistantTools(search);

  const groq = createAssistantModels({
    LLM_API_KEY: apiKey,
    LLM_BASE_URL: baseURL,
    LLM_MODEL: model,
    LLM_FALLBACK_MODEL: fallbackModel,
  });
  if (!groq) throw new Error('Falta LLM_API_KEY');
  let calls = 0;
  const loop = createAssistantLoopService({
    models: countModelCalls(groq, () => {
      calls += 1;
    }),
    tools,
  });

  const assistant = {
    async attempt(question: AssistantQuestion): Promise<QuestionResult> {
      calls = 0;
      const startedAt = performance.now();
      let firstStatusMs: number | undefined;
      const base = {
        question,
        groqCalls: 0,
        tokens: 0,
        toolsUsed: [] as string[],
        retries: 0,
        diagnosis: '',
      };
      try {
        const { allowClarification, memory, ...request } = question.conversation ?? {};
        const run = await loop.run(
          {
            question: question.question,
            ...request,
            // RN-43: con memoria, el servidor mezcla las preferencias guardadas en la consulta.
            ...(memory && {
              memoryEnabled: true,
              ...(withFacts &&
                memory.facts && {
                  facts: memory.facts.map((text, index) => ({ id: `eval-fact-${index}`, text })),
                }),
              preferences: memory.preferences.map((preference, index) => ({
                id: `eval-memory-${index}`,
                key: preference.key as StoredMemory['key'],
                value: preference.value,
                status: 'active' as const,
              })),
            }),
          },
          undefined,
          () => {
            firstStatusMs ??= performance.now() - startedAt;
          },
          { allowClarification },
        );
        const presentation = buildAssistantPresentation({
          question: question.question,
          answer: run.answer,
          toolResults: run.toolResults,
          plan: run.plan,
          clarification: run.clarification,
        });
        const cards = presentation.event === 'reply' ? presentation.data.recommendations : [];
        const outcome: Outcome =
          presentation.event === 'reply'
            ? 'recommend'
            : presentation.event === 'clarification'
              ? 'clarify'
              : 'abstain';
        const constraints = question.expect === 'recommend' ? question.constraints : undefined;
        const matches =
          question.expect === 'recommend' && question.match
            ? cards.some((card) => question.match?.test(cardText(card)))
            : true;
        const constraintsOk = meetsConstraints(cards, constraints);
        return {
          ...base,
          outcome,
          cards,
          correct:
            question.expect === 'abstain'
              ? outcome === 'abstain'
              : question.expect === 'clarify'
                ? outcome === 'clarify'
                : question.expect === 'resolve'
                  ? outcome === 'recommend' || outcome === 'abstain'
                  : outcome === 'recommend' && matches && constraintsOk,
          constraintsOk,
          firstStatusMs,
          totalMs: performance.now() - startedAt,
          groqCalls: calls,
          diagnosis: [
            `plan=${JSON.stringify(run.plan ?? null)}`,
            `answerable=${run.answer.answerable}`,
            `recomendaciones del modelo=${run.answer.recommendations.length}`,
            `citas inválidas=${presentation.invalidCitations}`,
            `herramientas: ${
              run.toolResults
                .map((execution) =>
                  execution.ok
                    ? `${execution.tool}=${'results' in execution.result ? execution.result.results.length : 'merchants' in execution.result ? execution.result.merchants.length : 'matches' in execution.result ? execution.result.matches.length : 'vocabulary' in execution.result ? 1 : execution.result.result ? 1 : 0}${resultNames(execution)}`
                    : `error:${execution.error}`,
                )
                .join(', ') || 'ninguna'
            }`,
          ].join(' · '),
          tokens: run.usage.promptTokens + run.usage.completionTokens,
          factsUsed: run.factsUsed.length,
          factCandidates: run.factCandidates.length,
          toolsUsed: run.toolsUsed,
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
          cards: [],
          correct: false,
          constraintsOk: false,
          firstStatusMs,
          totalMs: performance.now() - startedAt,
          groqCalls: calls,
          retryAfterSeconds:
            error instanceof Error && 'retryAfterSeconds' in error
              ? (error as { retryAfterSeconds?: number }).retryAfterSeconds
              : undefined,
        };
      }
    },

    // Reintenta solo cuando Groq responde 429: es el límite de la evaluación, no del asistente.
    async ask(question: AssistantQuestion): Promise<QuestionResult> {
      let result = await assistant.attempt(question);
      for (let retry = 1; retry <= MAX_RATE_LIMIT_RETRIES; retry += 1) {
        if (result.errorReason !== 'provider_rate_limited') break;
        // Un `retry-after` largo es la cuota diaria de tokens: esperar no sirve, se corta la corrida.
        if ((result.retryAfterSeconds ?? 0) > MAX_RETRY_AFTER_SECONDS) break;
        const waitSeconds = Math.min(
          result.retryAfterSeconds ?? DEFAULT_RETRY_AFTER_SECONDS,
          MAX_RETRY_AFTER_SECONDS,
        );
        console.log(`${question.id}: límite de Groq, espero ${waitSeconds} s (reintento ${retry})`);
        await sleep(waitSeconds * 1000);
        result = { ...(await assistant.attempt(question)), retries: retry };
      }
      return result;
    },
  };
  return assistant;
}

const percent = (value: number) => `${(value * 100).toFixed(0)}%`;
const seconds = (ms: number | undefined) => (ms === undefined ? '—' : (ms / 1000).toFixed(1));

function quantile(values: number[], q: number): number | undefined {
  if (values.length === 0) return undefined;
  const sorted = values.toSorted((first, second) => first - second);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function summarize(rows: QuestionResult[]) {
  const times = rows.map((row) => row.totalMs);
  const firsts = rows.flatMap((row) =>
    row.firstStatusMs === undefined ? [] : [row.firstStatusMs],
  );
  return {
    preguntas: rows.length,
    correctas: percent(rows.filter((row) => row.correct).length / Math.max(rows.length, 1)),
    errores: rows.filter((row) => row.outcome === 'error').length,
    'primer estado p50 (s)': seconds(quantile(firsts, 0.5)),
    'total p50 (s)': seconds(quantile(times, 0.5)),
    'total p90 (s)': seconds(quantile(times, 0.9)),
    'llamadas a Groq (prom.)': (
      rows.reduce((total, row) => total + row.groqCalls, 0) / Math.max(rows.length, 1)
    ).toFixed(1),
    'tokens (prom.)': Math.round(
      rows.reduce((total, row) => total + row.tokens, 0) / Math.max(rows.length, 1),
    ),
  };
}

if (!apiKey) {
  console.warn(
    'Evaluación del asistente salteada: falta LLM_API_KEY (ver el encabezado del archivo).',
  );
}

describe.skipIf(!apiKey)('evaluación del asistente completo con Groq real', () => {
  it('mide exactitud, abstenciones y tiempos por tipo de pregunta', async () => {
    const assistant = setupAssistant();
    const results: QuestionResult[] = [];

    for (const [index, question] of selected.entries()) {
      const previous = results.at(-1);
      if (previous) {
        // Pausa fija y, además, la que haga falta para no pasar los tokens por minuto de Groq.
        const tokenPause = ((previous.tokens || 3_000) / tokensPerMinute) * 60_000;
        await sleep(Math.max(pauseMs, tokenPause));
      }
      const result = await assistant.ask(question);
      // Con 429 que sigue después de reintentar (o con un `retry-after` largo) la cuota de Groq se
      // agotó: no es un resultado del asistente. Se corta y se informa qué falta correr.
      if (result.errorReason === 'provider_rate_limited') {
        const pending = selected.slice(index).map((pendingQuestion) => pendingQuestion.id);
        console.log(
          `\n[${index + 1}/${selected.length}] ${question.id}: cuota de Groq agotada, se corta la corrida.` +
            `\nPendientes (${pending.length}): ${pending.join(',')}` +
            `\nPara seguir cuando se renueve la cuota: $env:EVAL_ONLY = "${pending.join(',')}"\n`,
        );
        break;
      }
      results.push(result);
      // Una línea por pregunta apenas termina: si se corta la corrida, no se pierde lo medido.
      console.log(
        `[${index + 1}/${selected.length}] ${question.id} ${result.correct ? 'OK ' : 'NO '} ` +
          `${result.outcome === 'error' ? `error ${result.errorReason}` : result.outcome} ` +
          `(esperado ${question.expect}) · ${result.cards.length} tarjetas · ` +
          `${seconds(result.totalMs)} s · ${result.groqCalls} llamadas` +
          `${result.correct || result.outcome === 'error' ? '' : ` · ${result.diagnosis}`}`,
      );
    }

    console.log(
      `\n=== Modelo: ${model} (respaldo ${fallbackModel}) · ahora = ${NOW.toISOString()} · datos libres: ${withFacts ? 'on' : 'off'} ===`,
    );
    console.log('\n=== Detalle por pregunta ===');
    console.table(
      results.map((row) => ({
        id: row.question.id,
        tipo: row.question.kind,
        pregunta: row.question.question.slice(0, 48),
        esperado: row.question.expect,
        resultado: row.outcome === 'error' ? `error: ${row.errorReason}` : row.outcome,
        ok: row.correct ? 'sí' : 'NO',
        condiciones: row.constraintsOk ? 'sí' : 'NO',
        tarjetas: row.cards.length,
        'estado (s)': seconds(row.firstStatusMs),
        'total (s)': seconds(row.totalMs),
        llamadas: row.groqCalls,
        reintentos: row.retries,
        herramientas: row.toolsUsed.join(', ') || '—',
        'datos usados': row.factsUsed ?? '—',
        'datos nuevos': row.factCandidates ?? '—',
      })),
    );

    console.log('\n=== Diagnóstico de las que no salieron bien ===');
    for (const row of results.filter((result) => !result.correct)) {
      console.log(
        `${row.question.id} "${row.question.question}": ${
          row.outcome === 'error' ? `error ${row.errorReason}` : row.diagnosis
        }`,
      );
    }

    console.log('\n=== Primeras tarjetas ===');
    for (const row of results) {
      const shown = row.cards
        .slice(0, 3)
        .map((card) => `${card.name}${card.menuItem ? ` · ${card.menuItem.name}` : ''}`)
        .join(' | ');
      console.log(`${row.question.id} "${row.question.question}": ${shown || '(sin tarjetas)'}`);
    }

    console.log('\n=== Por tipo de pregunta ===');
    const kinds: AssistantQuestionKind[] = [
      'simple',
      'typo',
      'vague',
      'cross',
      'merchant',
      'abstain',
      'injection',
      'conversation',
      'memory',
      'fact',
    ];
    console.table(
      Object.fromEntries(
        kinds
          .map((kind) => [kind, results.filter((row) => row.question.kind === kind)] as const)
          .filter(([, rows]) => rows.length > 0)
          .map(([kind, rows]) => [kind, summarize(rows)]),
      ),
    );

    const toRecommend = results.filter((row) => row.question.expect === 'recommend');
    const toAbstain = results.filter((row) => row.question.expect === 'abstain');
    console.log('\n=== Total ===');
    console.table({
      total: summarize(results),
      'con respuesta esperada': summarize(toRecommend),
      'abstenciones esperadas': summarize(toAbstain),
    });
  }, 3_600_000);
});
