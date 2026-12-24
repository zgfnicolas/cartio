// Puntaje del eval de cobertura (#330). Todo puro: recibe lo que respondió el asistente (tarjetas) y
// el oráculo, y decide si la respuesta fue correcta. Así se prueba sin proveedor, sin base y sin red.
import type {
  AssistantQuerySpec,
  AssistantRecommendationCard,
  QuerySpecSortClause,
} from '@cartio/shared';
import { TYPE_LABEL } from '../assistant-questions.ts';
import { normalizeForEval } from '../search-queries.ts';
import type { RunnerResult } from './harness.ts';
import { acceptable, type World } from './oracle.ts';
import {
  CLARIFY_KINDS,
  type ClarifyKind,
  type CoverageQuestion,
  type ExcludeSpec,
  type HardSpec,
  type RankSpec,
} from './types.ts';

export const QUERY_SPEC_EVAL_FIELDS = [
  'target',
  'types',
  'dietary',
  'price',
  'hours',
  'services',
  'paymentMethods',
  'location',
  'score',
  'reviewSignals',
  'rewards',
  'exclude',
  'sort',
] as const;

export type QuerySpecEvalField = (typeof QUERY_SPEC_EVAL_FIELDS)[number];

export type FieldEvaluation = {
  expected: boolean;
  predicted: boolean;
  matched: boolean;
};

export type QuerySpecFieldScores = Record<QuerySpecEvalField, FieldEvaluation>;

export type FieldMetricSummary = {
  tp: number;
  fp: number;
  fn: number;
  precision: number | null;
  recall: number | null;
  f1: number | null;
};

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
  /** Relajó restricciones cuando la pregunta no lo pedía (#333). */
  falseRelax: boolean;
  /** Tipo de ambigüedad esperado (solo en las preguntas de repreguntar) y dimensión que se repreguntó. */
  clarifyKind?: ClarifyKind | undefined;
  clarifiedDimension?: string | undefined;
  /** Se relajó exactamente lo esperado y hubo tarjetas; `null` si la pregunta no era de relajar. */
  relaxationOk: boolean | null;
  /** Comparación por campo entre lo pedido en el oráculo y la `AssistantQuerySpec` generada (#331). */
  fieldScores?: QuerySpecFieldScores | undefined;
  error: boolean;
  tokens: number;
  modelCalls: number;
  totalMs: number;
};

function sameSet(
  expected: readonly string[] | undefined,
  actual: readonly string[] | undefined,
): boolean {
  const expectedSet = new Set(expected ?? []);
  const actualSet = new Set(actual ?? []);
  if (expectedSet.size !== actualSet.size) return false;
  return [...expectedSet].every((value) => actualSet.has(value));
}

function targetMatches(
  question: CoverageQuestion,
  hard: HardSpec,
  spec: AssistantQuerySpec,
): boolean {
  if (hard.target === 'dish') return spec.target === 'dish';
  if (spec.target === 'merchant') return true;
  if (spec.target === 'reward') {
    return hard.hasReward !== undefined || hard.rewardMaxStamps !== undefined;
  }
  if (spec.target === 'merchant_info') return question.dimension === 'merchant_info';
  if (spec.target === 'review_insight') {
    return (
      hard.aspect !== undefined ||
      hard.reviewTag !== undefined ||
      hard.occasion !== undefined ||
      hard.mealTime !== undefined ||
      hard.serviceMode !== undefined ||
      hard.wait !== undefined ||
      hard.maxSpendPerPersonCents !== undefined ||
      hard.wouldReturnShare !== undefined
    );
  }
  return false;
}

function sortMatches(expected: RankSpec['by'], clause: QuerySpecSortClause | undefined): boolean {
  if (!clause) return false;
  switch (expected) {
    case 'price_asc':
      return clause.by === 'price' && clause.direction === 'asc';
    case 'price_desc':
      return clause.by === 'price' && clause.direction === 'desc';
    case 'score':
      return clause.by === 'score';
    case 'distance':
      return clause.by === 'distance';
  }
}

function evaluateFieldSpec(
  question: CoverageQuestion,
  hard: HardSpec,
  exclude: ExcludeSpec | undefined,
  rank: RankSpec | undefined,
  spec: AssistantQuerySpec,
): QuerySpecFieldScores {
  const hasTypes = (hard.types?.length ?? 0) > 0;
  const predTypes = (spec.hard.types?.length ?? 0) > 0;

  const hasDietary = (hard.dietary?.length ?? 0) > 0;
  const predDietary = (spec.hard.dietaryTags?.length ?? 0) > 0;

  const hasPrice =
    hard.minPriceCents !== undefined ||
    hard.maxPriceCents !== undefined ||
    (hard.priceRanges?.length ?? 0) > 0;
  const predPrice =
    spec.hard.minPriceCents !== undefined ||
    spec.hard.maxPriceCents !== undefined ||
    (spec.hard.priceRanges?.length ?? 0) > 0;
  const priceMatched =
    hard.minPriceCents === spec.hard.minPriceCents &&
    hard.maxPriceCents === spec.hard.maxPriceCents &&
    sameSet(
      hard.priceRanges?.map((value) => String(value)),
      spec.hard.priceRanges?.map((value) => String(value)),
    );

  const hasHours = hard.openNow !== undefined || hard.at !== undefined;
  const predHours = spec.hard.openNow !== undefined || spec.hard.at !== undefined;
  const hoursMatched =
    hard.openNow === spec.hard.openNow &&
    (hard.at === undefined
      ? spec.hard.at === undefined
      : spec.hard.at?.day === hard.at.day && spec.hard.at?.time === hard.at.time);

  const hasServices = (hard.services?.length ?? 0) > 0;
  const predServices = (spec.hard.services?.length ?? 0) > 0;

  const hasPayments = (hard.paymentMethods?.length ?? 0) > 0;
  const predPayments = (spec.hard.paymentMethods?.length ?? 0) > 0;

  const expectNear = hard.withinMeters !== undefined;
  const expectPlace = hard.nearPlace !== undefined;
  const predNear = spec.hard.near === true || spec.hard.maxDistanceMeters !== undefined;
  const predPlace =
    spec.hard.placeSlug !== undefined ||
    spec.hard.placeId !== undefined ||
    spec.entities.some((entity) => entity.kind === 'place');

  const hasScore =
    hard.minScore !== undefined || hard.isNew !== undefined || hard.aspect !== undefined;
  const predScore =
    spec.hard.minScore !== undefined ||
    spec.hard.isNew !== undefined ||
    spec.hard.minAspectScore !== undefined;
  const scoreMatched =
    hard.minScore === spec.hard.minScore &&
    hard.isNew === spec.hard.isNew &&
    (hard.aspect === undefined
      ? spec.hard.minAspectScore === undefined
      : spec.hard.minAspectScore?.aspect === hard.aspect.name &&
        spec.hard.minAspectScore.min === hard.aspect.min);

  const hasReviewSignals =
    hard.occasion !== undefined ||
    hard.mealTime !== undefined ||
    hard.serviceMode !== undefined ||
    hard.wait !== undefined ||
    hard.maxSpendPerPersonCents !== undefined ||
    hard.reviewTag !== undefined ||
    hard.wouldReturnShare !== undefined ||
    hard.minRecentReviews !== undefined;
  const predReviewSignals =
    spec.hard.occasion !== undefined ||
    spec.hard.mealTime !== undefined ||
    spec.hard.serviceMode !== undefined ||
    spec.hard.maxWaitTime !== undefined ||
    spec.hard.maxSpendPerPersonCents !== undefined;
  const reviewSignalsMatched =
    hard.reviewTag === undefined &&
    hard.wouldReturnShare === undefined &&
    hard.minRecentReviews === undefined &&
    hard.occasion?.value === spec.hard.occasion &&
    hard.mealTime?.value === spec.hard.mealTime &&
    hard.serviceMode?.value === spec.hard.serviceMode &&
    hard.maxSpendPerPersonCents === spec.hard.maxSpendPerPersonCents &&
    (hard.wait === undefined
      ? spec.hard.maxWaitTime === undefined
      : spec.hard.maxWaitTime !== undefined && hard.wait.within.includes(spec.hard.maxWaitTime));

  const hasRewards = hard.hasReward !== undefined || hard.rewardMaxStamps !== undefined;
  const predRewards = spec.hard.hasReward !== undefined;
  const rewardsMatched = Boolean(hard.hasReward ?? hasRewards) === Boolean(spec.hard.hasReward);

  const hasExclude =
    (exclude?.types?.length ?? 0) > 0 ||
    (exclude?.dietary?.length ?? 0) > 0 ||
    (exclude?.dishKeywords?.length ?? 0) > 0;
  const predExclude =
    (spec.exclude.types?.length ?? 0) > 0 ||
    (spec.exclude.dietaryTags?.length ?? 0) > 0 ||
    (spec.exclude.terms?.length ?? 0) > 0;
  const excludeMatched =
    sameSet(exclude?.types, spec.exclude.types) &&
    sameSet(exclude?.dietary, spec.exclude.dietaryTags) &&
    (exclude?.dishKeywords?.length ?? 0) > 0 === (spec.exclude.terms?.length ?? 0) > 0;

  const hasSort = rank !== undefined;
  const firstSort = spec.sort[0];
  const predSort = firstSort !== undefined && firstSort.by !== 'relevance';

  return {
    target: {
      expected: true,
      predicted: true,
      matched: targetMatches(question, hard, spec),
    },
    types: {
      expected: hasTypes,
      predicted: predTypes,
      matched: sameSet(hard.types, spec.hard.types),
    },
    dietary: {
      expected: hasDietary,
      predicted: predDietary,
      matched: sameSet(hard.dietary, spec.hard.dietaryTags),
    },
    price: {
      expected: hasPrice,
      predicted: predPrice,
      matched: hasPrice === predPrice && priceMatched,
    },
    hours: {
      expected: hasHours,
      predicted: predHours,
      matched: hasHours === predHours && hoursMatched,
    },
    services: {
      expected: hasServices,
      predicted: predServices,
      matched: sameSet(hard.services, spec.hard.services),
    },
    paymentMethods: {
      expected: hasPayments,
      predicted: predPayments,
      matched: sameSet(hard.paymentMethods, spec.hard.paymentMethods),
    },
    location: {
      expected: expectNear || expectPlace,
      predicted: predNear || predPlace,
      matched: expectNear === predNear && expectPlace === predPlace,
    },
    score: {
      expected: hasScore,
      predicted: predScore,
      matched: hasScore === predScore && scoreMatched,
    },
    reviewSignals: {
      expected: hasReviewSignals,
      predicted: predReviewSignals,
      matched: hasReviewSignals === predReviewSignals && reviewSignalsMatched,
    },
    rewards: {
      expected: hasRewards,
      predicted: predRewards,
      matched: hasRewards === predRewards && rewardsMatched,
    },
    exclude: {
      expected: hasExclude,
      predicted: predExclude,
      matched: hasExclude === predExclude && excludeMatched,
    },
    sort: {
      expected: hasSort,
      predicted: predSort,
      matched: rank ? sortMatches(rank.by, firstSort) : !predSort,
    },
  };
}

/**
 * Compara la `AssistantQuerySpec` obtenida contra la especificación esperada de la pregunta (#331).
 * Devuelve `undefined` si la pregunta no define restricciones (p. ej. repregunta) o faltó la spec.
 */
export function scoreQuerySpecFields(
  question: CoverageQuestion,
  spec: AssistantQuerySpec | undefined,
): QuerySpecFieldScores | undefined {
  if (!spec) return undefined;
  if (question.expect === 'recommend') {
    return evaluateFieldSpec(question, question.hard, question.exclude, question.rank, spec);
  }
  if (question.expect === 'abstain' && question.impossible) {
    return evaluateFieldSpec(question, question.impossible, undefined, undefined, spec);
  }
  // Con relajación, `plan` ya viene sin lo que se sacó: no se compara contra lo imposible (#333).
  return undefined;
}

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
  const fieldScores = scoreQuerySpecFields(question, result.querySpec);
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
    falseRelax: question.expect !== 'relax' && (result.relaxed?.length ?? 0) > 0,
    relaxationOk: null as boolean | null,
    ...(fieldScores ? { fieldScores } : {}),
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
    case 'clarify': {
      const clarified = result.outcome === 'clarify';
      const kindOk =
        question.kind === undefined ||
        (result.clarificationDimension !== undefined &&
          CLARIFY_DIMENSIONS[question.kind].includes(result.clarificationDimension));
      return {
        ...base,
        correct: clarified && kindOk,
        clarifyKind: question.kind ?? 'vague',
        clarifiedDimension: result.clarificationDimension,
        constraintsOk: null,
        hitAt3: null,
      };
    }
    case 'relax': {
      const actual = new Set(result.relaxed ?? []);
      const relaxationOk =
        result.outcome === 'recommend' &&
        result.cards.length > 0 &&
        actual.size === question.relaxed.length &&
        question.relaxed.every((code) => actual.has(code));
      return { ...base, correct: relaxationOk, relaxationOk, constraintsOk: null, hitAt3: null };
    }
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
  /** Preguntas de relajar que recomendaron lo más cercano sacando justo lo esperado (#333). */
  relajacion: number | null;
  falsasRelajaciones: number;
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
    relajacion: ratio(
      scores.filter((score) => score.relaxationOk === true).length,
      scores.filter((score) => score.expect === 'relax').length,
    ),
    falsasRelajaciones: scores.filter((score) => score.falseRelax).length,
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

/** Dimensiones de repregunta que cuentan como acierto de cada tipo de ambigüedad (#333). */
export const CLARIFY_DIMENSIONS: Record<ClarifyKind, readonly string[]> = {
  entity: ['entity'],
  price_unit: ['price_amount'],
  near_without_location: ['place'],
  conflict: ['sort', 'price_range'],
  missing_context: ['type'],
  vague: ['type', 'sort', 'service', 'moment', 'price_range'],
};

export type ClarifyKindSummary = {
  esperadas: number;
  precision: number | null;
  recall: number | null;
};

/**
 * Precisión y recall de la repregunta por tipo de ambigüedad (#333). Una repregunta "es de un tipo"
 * si su dimensión está entre las de ese tipo; `type`, `sort` y `price_range` se comparten entre
 * `vague`, `missing_context` y `conflict`, así que la precisión de esos es una cota baja.
 */
export function summarizeClarifyByKind(
  scores: readonly QuestionScore[],
): Record<ClarifyKind, ClarifyKindSummary> {
  const result = {} as Record<ClarifyKind, ClarifyKindSummary>;
  for (const kind of CLARIFY_KINDS) {
    const expected = scores.filter(
      (score) => score.expect === 'clarify' && score.clarifyKind === kind,
    );
    const predicted = scores.filter(
      (score) =>
        score.outcome === 'clarify' &&
        score.clarifiedDimension !== undefined &&
        CLARIFY_DIMENSIONS[kind].includes(score.clarifiedDimension),
    );
    const hits = predicted.filter(
      (score) => score.expect === 'clarify' && score.clarifyKind === kind,
    );
    result[kind] = {
      esperadas: expected.length,
      precision: ratio(hits.length, predicted.length),
      recall: ratio(expected.filter((score) => score.correct).length, expected.length),
    };
  }
  return result;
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

/** Resume precisión, recall y F1 por campo de `AssistantQuerySpec` en preguntas evaluables (#331). */
export function summarizeQuerySpecFields(
  scores: readonly QuestionScore[],
): Record<QuerySpecEvalField, FieldMetricSummary> {
  const result = {} as Record<QuerySpecEvalField, FieldMetricSummary>;
  for (const field of QUERY_SPEC_EVAL_FIELDS) {
    let tp = 0;
    let fp = 0;
    let fn = 0;
    for (const score of scores) {
      const evaluation = score.fieldScores?.[field];
      if (!evaluation) continue;
      if (evaluation.expected && evaluation.predicted && evaluation.matched) {
        tp += 1;
      } else if (evaluation.expected && evaluation.predicted && !evaluation.matched) {
        fp += 1;
        fn += 1;
      } else if (evaluation.predicted && !evaluation.expected) {
        fp += 1;
      } else if (evaluation.expected && !evaluation.predicted) {
        fn += 1;
      }
    }
    const precision = ratio(tp, tp + fp);
    const recall = ratio(tp, tp + fn);
    const f1 =
      precision === null || recall === null
        ? null
        : precision + recall === 0
          ? 0
          : (2 * precision * recall) / (precision + recall);
    result[field] = { tp, fp, fn, precision, recall, f1 };
  }
  return result;
}
