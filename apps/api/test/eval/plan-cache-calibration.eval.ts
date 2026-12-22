// Calibración empírica del umbral y la guardia de polaridad del caché de planes (`#326`, `RN-45`).
// Usa el modelo local real `Xenova/multilingual-e5-small` (requiere `apps/api/.cache/huggingface`).
import { describe, expect, it } from 'vitest';
import { passageEmbedder } from '../../src/modules/assistant/assistant-embeddings.ts';
import {
  PLAN_CACHE_SIMILARITY_THRESHOLD,
  hasCompatibleCacheModifiers,
  normalizePlanCacheQuestion,
} from '../../src/modules/assistant/assistant-plan-cache.rules.ts';

const EQUIVALENT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['¿Dónde tomo un café barato?', 'busco café económico'],
  ['algún café barato', 'café económico'],
  ['lugares abiertos ahora', 'qué está abierto ahora'],
  ['milanesa cerca mío', 'donde comer milanesa cerca'],
  ['heladería mejor puntuada', 'la mejor heladería'],
  ['pizzería con delivery', 'pizza con envío'],
  ['algo sin TACC', 'comida apta para celíaco'],
  ['hamburguesa menos de $10.000', 'hamburguesas hasta $10.000'],
  ['cafetería con wifi', 'café con wifi'],
  ['restaurante vegetariano', 'lugar veggie'],
  ['algo rápido para almorzar', 'almuerzo rápido'],
  ['parrilla para ir en familia', 'parrilla familiar'],
];

const OPPOSITE_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['café barato', 'café caro'],
  ['comida con TACC', 'comida sin TACC'],
  ['plato picante', 'plato sin picante'],
  ['helado vegano', 'helado no vegano'],
  ['menos de $10.000', 'más de $10.000'],
  ['hamburguesa menos de $10.000', 'hamburguesa menos de $20.000'],
  ['abierto ahora', 'cerrado ahora'],
  ['abierto ahora', 'abierto mañana'],
  ['café por la mañana', 'café mañana'],
  ['café abierto al mediodía', 'café abierto a la noche'],
  ['abierto hoy', 'abierto el domingo'],
  ['menos de 10 lucas', 'menos de 10 gamba'],
  ['café con azúcar', 'café sin azúcar'],
  ['el más barato', 'el más caro'],
  ['la mejor heladería', 'la peor heladería'],
  ['pizzería con delivery', 'pizzería para llevar'],
  ['pizzería con débito', 'pizzería con crédito'],
  ['café cerca mío', 'café'],
];

const DISTINCT_TOPIC_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['pizza barata', 'helado barato'],
  ['café con wifi', 'parrilla con wifi'],
  ['milanesa cerca', 'empanadas cerca'],
  ['hamburguesa abierta ahora', 'heladería abierta ahora'],
];

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  for (let index = 0; index < a.length; index += 1) {
    dot += (a[index] ?? 0) * (b[index] ?? 0);
  }
  return dot;
}

type PairResult = {
  pair: string;
  similarity: number;
  accepted: boolean;
  reason: 'accepted' | 'below_threshold' | 'modifier_guard' | 'both';
};

async function evaluatePairs(
  pairs: ReadonlyArray<readonly [string, string]>,
): Promise<PairResult[]> {
  const results: PairResult[] = [];
  for (const [incoming, cached] of pairs) {
    const n1 = normalizePlanCacheQuestion(incoming);
    const n2 = normalizePlanCacheQuestion(cached);
    const [e1, e2] = await Promise.all([
      passageEmbedder.embedQuery(n1),
      passageEmbedder.embedQuery(n2),
    ]);
    const similarity = Number(cosineSimilarity(e1, e2).toFixed(4));
    const aboveThreshold = similarity >= PLAN_CACHE_SIMILARITY_THRESHOLD;
    const modifiersMatch = hasCompatibleCacheModifiers(n1, n2);
    const accepted = aboveThreshold && modifiersMatch;
    const reason = accepted
      ? 'accepted'
      : !aboveThreshold && !modifiersMatch
        ? 'both'
        : !aboveThreshold
          ? 'below_threshold'
          : 'modifier_guard';
    results.push({ pair: `${incoming} <> ${cached}`, similarity, accepted, reason });
  }
  return results;
}

describe('calibración empírica del caché de planes (RN-45)', () => {
  it('rn45 mide similitud con e5-small, garantiza 0 falsos positivos en opuestos y temas distintos y alcanza el piso en equivalentes', async () => {
    await passageEmbedder.preload();

    const oppositeResults = await evaluatePairs(OPPOSITE_PAIRS);
    const equivalentResults = await evaluatePairs(EQUIVALENT_PAIRS);
    const distinctTopicResults = await evaluatePairs(DISTINCT_TOPIC_PAIRS);

    console.info('CAL_OPPOSITES', JSON.stringify(oppositeResults));
    console.info('CAL_EQUIVALENTS', JSON.stringify(equivalentResults));
    console.info('CAL_DISTINCT_TOPICS', JSON.stringify(distinctTopicResults));

    expect(oppositeResults.filter((row) => row.accepted)).toEqual([]);
    expect(distinctTopicResults.filter((row) => row.accepted)).toEqual([]);
    expect(equivalentResults.filter((row) => row.accepted).length).toBeGreaterThanOrEqual(6);
  }, 120_000);
});
