// Eval de cobertura del asistente (#330, spec 19). No corre en el CI: levanta PostgreSQL con
// Testcontainers, carga el seed de demo, calcula los embeddings con el modelo local y hace cada
// pregunta contra el proveedor real, con el mismo bucle y las mismas herramientas que la API. Cada
// respuesta se verifica contra el oráculo (`oracle.ts`), que sale del seed: no hay respuestas a mano.
// El modelo no es determinista: no hay pisos de regresión, se anota la línea de base y la diferencia.
//
// Uso (PowerShell, la clave se pide sin escribirla en el comando ni en un archivo):
//   $env:LLM_API_KEY = Read-Host "Clave de Groq"
//   $env:EVAL_SUBSET = "smoke"        # unas 40 preguntas, para cada PR
//   npm run eval:coverage -w apps/api
//   Remove-Item Env:LLM_API_KEY
// Sin EVAL_SUBSET corre las 251 preguntas: son unos 630.000 tokens (docs/eval/assistant-baseline.md) y el plan gratuito de Groq
// da unos 200.000 por día, así que se corre en unos 4 días, por tandas con EVAL_ONLY (ids o dimensiones separadas por
// coma, p. ej. "pr01,dietary"). Otras variables: EVAL_PAUSE_MS (8000 por defecto), EVAL_TPM (6000),
// EVAL_LABEL (nombre de la corrida en el JSON), LLM_BASE_URL, LLM_MODEL y LLM_FALLBACK_MODEL.
// Con EVAL_RUNNER=ai-sdk, EVAL_MAX_RETRIES (0 a 6) deja que el SDK espere el `retry-after` de un 429 y siga.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { createDb } from '../../../src/db/client.ts';
import { merchants } from '../../../src/db/schema/index.ts';
import { DEMO_CUSTOMER } from '../../../src/db/seed/catalog/people.ts';
import { generateSeed } from '../../../src/db/seed/generate.ts';
import { seedId } from '../../../src/db/seed/ids.ts';
import { createGroqRunner, EVAL_NOW, prepareEvalDatabase, type RunnerResult } from './harness.ts';
import { buildWorld } from './oracle.ts';
import { coverageQuestions } from './questions/index.ts';
import {
  scoreQuestion,
  summarize,
  summarizeBy,
  summarizeClarifyByKind,
  summarizeQuerySpecFields,
  type QuestionScore,
  type Summary,
} from './score.ts';
import { createAiSdkRunner } from './ai-sdk-runner.ts';
import { readKey, resolveProvider } from './providers.ts';
import { smokeQuestions } from './subset.ts';

// Sin EVAL_RUNNER corre el asistente de producción (`createAssistantLoopService`, el mismo de la API).
// EVAL_RUNNER=ai-sdk corre la prueba técnica de #321 (`generateText` directo, sin comprensión, repreguntas,
// relajación ni cadena de proveedores): sirve para comparar modelos, no para medir el producto.
const runnerKind = process.env['EVAL_RUNNER']?.trim() === 'ai-sdk' ? 'ai-sdk' : 'actual';
const provider = resolveProvider(process.env['EVAL_PROVIDER']?.trim() || 'groq');
const apiKey = runnerKind === 'ai-sdk' ? readKey(provider) : process.env['LLM_API_KEY']?.trim();
const baseURL = process.env['LLM_BASE_URL']?.trim() || 'https://api.groq.com/openai/v1';
const model =
  process.env['EVAL_MODEL']?.trim() ||
  process.env['LLM_MODEL']?.trim() ||
  (runnerKind === 'ai-sdk' ? provider.defaultModel : 'openai/gpt-oss-120b');
const fallbackModel = process.env['LLM_FALLBACK_MODEL']?.trim() || 'openai/gpt-oss-20b';
const pauseMs = Number(process.env['EVAL_PAUSE_MS'] ?? 8_000);
// Tokens por minuto de la capa gratuita de Groq (gpt-oss-120b: 8000). Después de cada pregunta se
// espera lo que haga falta para no pasarlo.
const tokensPerMinute = Number(process.env['EVAL_TPM'] ?? 6_000);
const label = process.env['EVAL_LABEL']?.trim() || 'asistente-actual';
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const only = (process.env['EVAL_ONLY'] ?? '')
  .split(',')
  .map((part) => part.trim())
  .filter((part) => part !== '');
const base =
  process.env['EVAL_SUBSET'] === 'smoke' ? smokeQuestions(coverageQuestions) : coverageQuestions;
const selected = base.filter(
  (question) =>
    only.length === 0 || only.includes(question.id) || only.includes(question.dimension),
);

const world = buildWorld(
  generateSeed({ now: EVAL_NOW, passwordHashes: { demo: 'hash-demo', admin: 'hash-admin' } }),
  EVAL_NOW,
);

// Como en producción, siempre hay sesión: las herramientas personales leen los datos de este cliente (#334).
const demoCustomerId = seedId(`user:${DEMO_CUSTOMER}`);

const db = createDb(inject('databaseUrl'));

beforeAll(async () => {
  await prepareEvalDatabase(db);
}, 900_000);

afterAll(async () => {
  await db.$client.end();
});

const percent = (value: number | null) => (value === null ? '—' : `${(value * 100).toFixed(0)}%`);
const seconds = (ms: number | null) => (ms === null ? '—' : (ms / 1000).toFixed(1));
const rounded = (value: number | null) => (value === null ? '—' : value.toFixed(1));

function row(summary: Summary) {
  return {
    preguntas: summary.preguntas,
    correctas: percent(summary.correctas),
    restricciones: percent(summary.restricciones),
    'hit@3': percent(summary.hitAt3),
    abstención: percent(summary.abstencion),
    'repregunta prec.': percent(summary.repreguntaPrecision),
    'repregunta recall': percent(summary.repreguntaRecall),
    'falsas repreg.': summary.falsasRepreguntas,
    relajación: percent(summary.relajacion),
    'falsas relaj.': summary.falsasRelajaciones,
    errores: summary.errores,
    'tokens (prom.)': summary.tokensPromedio === null ? '—' : Math.round(summary.tokensPromedio),
    'llamadas (prom.)': rounded(summary.llamadasPromedio),
    'total p50 (s)': seconds(summary.totalP50Ms),
    'total p90 (s)': seconds(summary.totalP90Ms),
  };
}

const table = (groups: Record<string, Summary>) =>
  console.table(
    Object.fromEntries(Object.entries(groups).map(([name, summary]) => [name, row(summary)])),
  );

if (!apiKey) {
  console.warn('Eval de cobertura salteado: falta LLM_API_KEY (ver el encabezado del archivo).');
}

describe.skipIf(!apiKey)('eval de cobertura del asistente con el proveedor real', () => {
  it('el seed de la base es el mismo que usa el oráculo', async () => {
    const rows = await db.select({ id: merchants.id }).from(merchants);
    expect(new Set(rows.map((item) => item.id))).toEqual(new Set(world.merchants.keys()));
  });

  it('mide cumplimiento de restricciones, hit@3, repreguntas y abstenciones por dimensión', async () => {
    const runner =
      runnerKind === 'ai-sdk'
        ? createAiSdkRunner(db, {
            model: provider.create(apiKey ?? '', model, process.env['EVAL_BASE_URL']?.trim()),
            label: `${provider.id}/${model}`,
            answerMode: process.env['EVAL_ANSWER_MODE']?.trim() === 'tool' ? 'tool' : 'output',
          })
        : createGroqRunner(db, { apiKey: apiKey ?? '', baseURL, model, fallbackModel });
    const scores: QuestionScore[] = [];
    const results = new Map<string, RunnerResult>();

    for (const [index, question] of selected.entries()) {
      const previous = [...results.values()].at(-1);
      if (previous) {
        // Pausa fija y, además, la que haga falta para no pasar los tokens por minuto.
        const tokenPause = ((previous.tokens || 3_000) / tokensPerMinute) * 60_000;
        await sleep(Math.max(pauseMs, tokenPause));
      }
      const result = await runner.ask({ ...question, customerId: demoCustomerId });
      // Con un 429 que sigue después de reintentar (o con un `retry-after` largo) la cuota se agotó:
      // no es un resultado del asistente. Se corta y se informa qué falta correr.
      if (result.errorReason === 'provider_rate_limited') {
        const pending = selected.slice(index).map((pendingQuestion) => pendingQuestion.id);
        console.log(
          `\n[${index + 1}/${selected.length}] ${question.id}: cuota agotada, se corta la corrida.` +
            // Un 429 puede ser la cuota de la cuenta o el límite del proveedor del modelo (en OpenRouter
            // los gratuitos comparten cupo): el detalle dice cuál.
            `\nDetalle: ${result.diagnosis || '(sin detalle)'}` +
            (result.retryAfterSeconds === undefined
              ? ''
              : `\nretry-after: ${result.retryAfterSeconds} s`) +
            `\nPendientes (${pending.length}): ${pending.join(',')}` +
            `\nPara seguir cuando se renueve: $env:EVAL_ONLY = "${pending.join(',')}"\n`,
        );
        break;
      }
      const score = scoreQuestion(world, question, result);
      scores.push(score);
      results.set(question.id, result);
      // Una línea por pregunta apenas termina: si se corta la corrida, no se pierde lo medido.
      console.log(
        `[${index + 1}/${selected.length}] ${question.id} ${score.correct ? 'OK ' : 'NO '} ` +
          `${result.outcome === 'error' ? `error ${result.errorReason}` : result.outcome} ` +
          `(esperado ${question.expect}) · ${result.cards.length} tarjetas · ` +
          `${seconds(result.totalMs)} s · ${result.modelCalls} llamadas` +
          `${score.correct ? '' : ` · ${result.diagnosis}`}`,
      );
    }

    console.log(
      `\n=== Runner: ${runnerKind}${runnerKind === 'ai-sdk' ? ` (${provider.id})` : ''} · modelo: ${model} (respaldo ${fallbackModel}) · ahora = ${EVAL_NOW.toISOString()} ===`,
    );
    console.log('\n=== Por dimensión ===');
    table(summarizeBy(scores, (score) => score.dimension));
    console.log('\n=== Por soporte del asistente actual ===');
    table(
      summarizeBy(scores, (score) =>
        score.supportedToday ? 've el dato (supportedToday)' : 'no ve el dato',
      ),
    );
    console.log('\n=== Total ===');
    table({ total: summarize(scores) });
    console.log('\n=== Repreguntas por tipo de ambigüedad (#333) ===');
    console.table(
      Object.fromEntries(
        Object.entries(summarizeClarifyByKind(scores)).map(([kind, metrics]) => [
          kind,
          {
            esperadas: metrics.esperadas,
            precisión: percent(metrics.precision),
            recall: percent(metrics.recall),
          },
        ]),
      ),
    );

    const fieldSummary = summarizeQuerySpecFields(scores);
    if (scores.some((score) => score.fieldScores !== undefined)) {
      console.log('\n=== Comprensión de la consulta (precisión / recall por campo) ===');
      console.table(
        Object.fromEntries(
          Object.entries(fieldSummary).map(([field, metrics]) => [
            field,
            {
              tp: metrics.tp,
              fp: metrics.fp,
              fn: metrics.fn,
              precisión: percent(metrics.precision),
              recall: percent(metrics.recall),
              f1: percent(metrics.f1),
            },
          ]),
        ),
      );
    }

    // JSON con todo lo medido, para comparar corridas. Va a un directorio que git ignora.
    const directory = resolve(import.meta.dirname, '../../../.eval-results');
    mkdirSync(directory, { recursive: true });
    const file = resolve(
      directory,
      `${new Date().toISOString().replaceAll(':', '-')}-${label}.json`,
    );
    writeFileSync(
      file,
      JSON.stringify(
        {
          label,
          model,
          fallbackModel,
          now: EVAL_NOW.toISOString(),
          subset: process.env['EVAL_SUBSET'] ?? 'completo',
          total: summarize(scores),
          byDimension: summarizeBy(scores, (score) => score.dimension),
          querySpecByField: fieldSummary,
          questions: scores.map((score) => ({
            ...score,
            diagnosis: results.get(score.id)?.diagnosis,
            cards: results.get(score.id)?.cards.map((card) => ({
              merchantId: card.merchantId,
              name: card.name,
              menuItem: card.menuItem?.name,
            })),
          })),
        },
        null,
        2,
      ),
    );
    console.log(`\nResultados guardados en ${file}`);
  }, 3_600_000);
});
