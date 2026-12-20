// Puntaje del eval de cobertura (#330). Todo puro: recibe lo que respondió el asistente (tarjetas) y
// el oráculo, y decide si la respuesta fue correcta. Así se prueba sin proveedor, sin base y sin red.
import type { AssistantRecommendationCard } from '@cartio/shared';
import { TYPE_LABEL } from '../assistant-questions.ts';
import { normalizeForEval } from '../search-queries.ts';
import type { RunnerResult } from './harness.ts';
import { acceptable, type World } from './oracle.ts';
import type { CoverageQuestion } from './types.ts';

export type QuestionScore = {
  id: string;
  dimension: CoverageQuestion['dimension'];
  supportedToday: boolean;
  expect: CoverageQuestion['expect'];
  outcome: RunnerResult['outcome'];
  /** La respuesta fue la esperada (recomendar bien, abstenerse o repreguntar según la pregunta). */
  correct: boolean;
  /** Toda tarjeta cumple lo duro de la pregunta según el oráculo; `null` si no había nada que comprobar. */
  constraintsOk: boolean | null;
  /** Alguna tarjeta está entre los primeros del orden pedido; `null` si la pregunta no pide un orden. */
  hitAt3: boolean | null;
  /** Repreguntó cuando la pregunta se podía responder. */
  falseClarify: boolean;
  error: boolean;
  tokens: number;
  modelCalls: number;
  totalMs: number;
};

/** Lo que un lector ve en la tarjeta, para compararlo con una expresión heredada. */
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

function scoreRecommendation(
  world: World,
  question: Extract<CoverageQuestion, { expect: 'recommend' }>,
  cards: readonly AssistantRecommendationCard[],
): { constraintsOk: boolean; textMatchOk: boolean; hitAt3: boolean | null } {
  const answers = acceptable(world, question);
  const constraintsOk =
    cards.length > 0 &&
    cards.every(
      (card) =>
        answers.merchantIds.has(card.merchantId) &&
        // Con plato, el plato también tiene que cumplir (un comercio sin plato se acepta).
        (card.menuItem === undefined ||
          question.hard.target === 'merchant' ||
          answers.dishIds.has(card.menuItem.menuItemId)),
    );
  const textMatchOk =
    question.textMatch === undefined ||
    cards.some((card) => question.textMatch?.test(cardText(card)));

  let hitAt3: boolean | null = null;
  if (question.rank) {
    const idealMerchants = new Set(
      question.hard.target === 'merchant'
        ? answers.ideal
        : world.dishes
            .filter((dish) => answers.ideal.includes(dish.id))
            .map((dish) => dish.merchantId),
    );
    hitAt3 = cards.some((card) =>
      question.hard.target === 'dish' && card.menuItem
        ? answers.ideal.includes(card.menuItem.menuItemId)
        : idealMerchants.has(card.merchantId),
    );
  }
  return { constraintsOk, textMatchOk, hitAt3 };
}

export function scoreQuestion(
  world: World,
  question: CoverageQuestion,
  result: RunnerResult,
): QuestionScore {
  const base = {
    id: question.id,
    dimension: question.dimension,
    supportedToday: question.supportedToday,
    expect: question.expect,
    outcome: result.outcome,
    error: result.outcome === 'error',
    tokens: result.tokens,
    modelCalls: result.modelCalls,
    totalMs: result.totalMs,
    falseClarify: question.expect !== 'clarify' && result.outcome === 'clarify',
  };

  switch (question.expect) {
    case 'recommend': {
      if (result.outcome !== 'recommend') {
        return {
          ...base,
          correct: false,
          constraintsOk: null,
          hitAt3: question.rank ? false : null,
        };
      }
      const { constraintsOk, textMatchOk, hitAt3 } = scoreRecommendation(
        world,
        question,
        result.cards,
      );
      return { ...base, correct: constraintsOk && textMatchOk, constraintsOk, hitAt3 };
    }
    case 'abstain':
      return { ...base, correct: result.outcome === 'abstain', constraintsOk: null, hitAt3: null };
    case 'clarify':
      return { ...base, correct: result.outcome === 'clarify', constraintsOk: null, hitAt3: null };
    case 'resolve':
      return {
        ...base,
        correct: result.outcome === 'recommend' || result.outcome === 'abstain',
        constraintsOk: null,
        hitAt3: null,
      };
  }
}

export type Summary = {
  preguntas: number;
  correctas: number | null;
  /** Entre las que se esperaba recomendar y recomendó: cuántas cumplen todo lo duro. */
  restricciones: number | null;
  /** Entre las que piden un orden: cuántas tienen alguna tarjeta entre las primeras ideales. */
  hitAt3: number | null;
  /** Abstenciones esperadas que se abstuvieron. */
  abstencion: number | null;
  repreguntaPrecision: number | null;
  repreguntaRecall: number | null;
  falsasRepreguntas: number;
  errores: number;
  tokensPromedio: number | null;
  llamadasPromedio: number | null;
  totalP50Ms: number | null;
  totalP90Ms: number | null;
};

const ratio = (hits: number, total: number): number | null => (total === 0 ? null : hits / total);
const average = (values: readonly number[]): number | null =>
  values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;

function quantile(values: readonly number[], q: number): number | null {
  if (values.length === 0) return null;
  const sorted = values.toSorted((first, second) => first - second);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? null;
}

export function summarize(scores: readonly QuestionScore[]): Summary {
  const checked = scores.filter((score) => score.constraintsOk !== null);
  const ranked = scores.filter((score) => score.hitAt3 !== null);
  const toAbstain = scores.filter((score) => score.expect === 'abstain');
  const predictedClarify = scores.filter((score) => score.outcome === 'clarify');
  const toClarify = scores.filter((score) => score.expect === 'clarify');
  const clarifiedRight = scores.filter(
    (score) => score.expect === 'clarify' && score.outcome === 'clarify',
  );
  const answered = scores.filter((score) => !score.error);
  return {
    preguntas: scores.length,
    correctas: ratio(scores.filter((score) => score.correct).length, scores.length),
    restricciones: ratio(checked.filter((score) => score.constraintsOk).length, checked.length),
    hitAt3: ratio(ranked.filter((score) => score.hitAt3).length, ranked.length),
    abstencion: ratio(toAbstain.filter((score) => score.correct).length, toAbstain.length),
    repreguntaPrecision: ratio(clarifiedRight.length, predictedClarify.length),
    repreguntaRecall: ratio(clarifiedRight.length, toClarify.length),
    falsasRepreguntas: scores.filter((score) => score.falseClarify).length,
    errores: scores.length - answered.length,
    tokensPromedio: average(answered.map((score) => score.tokens)),
    llamadasPromedio: average(answered.map((score) => score.modelCalls)),
    totalP50Ms: quantile(
      answered.map((score) => score.totalMs),
      0.5,
    ),
    totalP90Ms: quantile(
      answered.map((score) => score.totalMs),
      0.9,
    ),
  };
}

export function summarizeBy(
  scores: readonly QuestionScore[],
  key: (score: QuestionScore) => string,
): Record<string, Summary> {
  const groups = new Map<string, QuestionScore[]>();
  for (const score of scores) {
    const group = groups.get(key(score)) ?? [];
    group.push(score);
    groups.set(key(score), group);
  }
  return Object.fromEntries([...groups].map(([name, group]) => [name, summarize(group)]));
}
