import type {
  QuerySpecReviewAspect,
  QuerySpecSoftPreference,
  QuerySpecSoftPreferenceEntry,
  QuerySpecSortClause,
  WaitTime,
} from '@cartio/shared';

export type RankingWeights = {
  relevance: number;
  adjustedScore: number;
  aspectScore: number;
  proximity: number;
  priceFit: number;
  popularity: number;
  novelty: number;
};

export const DEFAULT_RANKING_WEIGHTS: RankingWeights = {
  relevance: 0.35,
  adjustedScore: 0.3,
  aspectScore: 0.1,
  proximity: 0.1,
  priceFit: 0.07,
  popularity: 0.05,
  novelty: 0.03,
};

export const WAIT_TIME_ORDER = {
  under_10: 1,
  from_10_to_20: 2,
  from_20_to_40: 3,
  over_40: 4,
} as const satisfies Record<WaitTime, number>;

const POPULARITY_CAP_REVIEWS = 30;
const PROXIMITY_HALF_DECAY_METERS = 1_000;

export type RankableAssistantCandidate = {
  id: string;
  adjustedScore: number;
  isNew?: boolean | undefined;
  similarity?: number | undefined;
  relevanceScore?: number | undefined;
  priceCents?: number | undefined;
  medianSpendPerPersonCents?: number | undefined;
  priceRange?: number | undefined;
  distanceMeters?: number | undefined;
  aspectScores?: Partial<Record<QuerySpecReviewAspect, number | null | undefined>> | undefined;
  recentReviews90d?: number | undefined;
  typicalWaitTime?: WaitTime | null | undefined;
  hasReward?: boolean | undefined;
  verifiedTags?: readonly string[] | undefined;
};

export type RankCandidatesOptions = {
  sort?: readonly QuerySpecSortClause[] | undefined;
  soft?: readonly QuerySpecSoftPreferenceEntry[] | undefined;
  near?: boolean | undefined;
  maxPriceCents?: number | undefined;
};

const SOFT_ASPECT_MAP: Partial<Record<QuerySpecSoftPreference, QuerySpecReviewAspect>> = {
  good_food: 'food',
  good_service: 'service',
  good_ambience: 'ambience',
  quiet: 'ambience',
  good_value: 'valueForMoney',
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(value, 0), 1);
}

/**
 * Ajusta y normaliza los pesos del ranking multicriterio según las preferencias blandas (`#332`, D8).
 */
export function deriveRankingWeights(
  soft: readonly QuerySpecSoftPreferenceEntry[] = [],
  near = false,
): RankingWeights {
  const weights: RankingWeights = { ...DEFAULT_RANKING_WEIGHTS };
  if (near) weights.proximity += 0.15;

  for (const { preference, weight } of soft) {
    const boost = 0.25 * clamp01(weight);
    switch (preference) {
      case 'cheap':
      case 'expensive':
        weights.priceFit += boost;
        break;
      case 'quiet':
      case 'good_ambience':
      case 'good_service':
      case 'good_food':
      case 'good_value':
      case 'fast':
      case 'generous_portions':
      case 'family_friendly':
      case 'work_friendly':
        weights.aspectScore += boost;
        break;
      case 'near':
        weights.proximity += boost;
        break;
      case 'popular':
        weights.popularity += boost;
        break;
      case 'new':
        weights.novelty += boost;
        break;
      case 'reward':
        weights.relevance += boost * 0.5;
        weights.adjustedScore += boost * 0.5;
        break;
    }
  }

  const total =
    weights.relevance +
    weights.adjustedScore +
    weights.aspectScore +
    weights.proximity +
    weights.priceFit +
    weights.popularity +
    weights.novelty;
  if (total <= 0) return DEFAULT_RANKING_WEIGHTS;

  return {
    relevance: weights.relevance / total,
    adjustedScore: weights.adjustedScore / total,
    aspectScore: weights.aspectScore / total,
    proximity: weights.proximity / total,
    priceFit: weights.priceFit / total,
    popularity: weights.popularity / total,
    novelty: weights.novelty / total,
  };
}

function resolveRequestedAspect(
  soft: readonly QuerySpecSoftPreferenceEntry[] | undefined,
  sort: readonly QuerySpecSortClause[] | undefined,
): QuerySpecReviewAspect | undefined {
  const sortAspect = sort?.find((clause) => clause.by === 'aspect')?.aspect;
  if (sortAspect) return sortAspect;
  for (const entry of soft ?? []) {
    const mapped = SOFT_ASPECT_MAP[entry.preference];
    if (mapped) return mapped;
  }
  return undefined;
}

function effectivePrice(candidate: RankableAssistantCandidate): number | undefined {
  return candidate.priceCents ?? candidate.medianSpendPerPersonCents;
}

function priceRangeFit(
  candidate: RankableAssistantCandidate,
  preferExpensive: boolean,
  minPrice: number | undefined,
  maxPrice: number | undefined,
  maxBudget: number | undefined,
): number {
  const price = effectivePrice(candidate);
  if (price !== undefined) {
    if (maxBudget !== undefined && maxBudget > 0) {
      if (price > maxBudget) return 0;
      return clamp01(1 - price / (maxBudget * 1.25));
    }
    if (minPrice !== undefined && maxPrice !== undefined && maxPrice > minPrice) {
      const ratio = (price - minPrice) / (maxPrice - minPrice);
      return clamp01(preferExpensive ? ratio : 1 - ratio);
    }
    return preferExpensive ? 0.5 : 1;
  }
  if (candidate.priceRange !== undefined) {
    const ratio = clamp01((candidate.priceRange - 1) / 3);
    return preferExpensive ? ratio : 1 - ratio;
  }
  return 0.5;
}

function computeAspectFeature(
  candidate: RankableAssistantCandidate,
  requestedAspect: QuerySpecReviewAspect | undefined,
  soft: readonly QuerySpecSoftPreferenceEntry[],
): number {
  let score: number;
  if (requestedAspect) {
    const raw = candidate.aspectScores?.[requestedAspect];
    score = raw !== undefined && raw !== null ? clamp01(raw / 5) : 0;
  } else {
    const values = Object.values(candidate.aspectScores ?? {}).filter(
      (value): value is number => typeof value === 'number' && Number.isFinite(value),
    );
    score =
      values.length > 0 ? clamp01(values.reduce((acc, v) => acc + v, 0) / (values.length * 5)) : 0;
  }

  for (const { preference } of soft) {
    if (preference === 'fast' && candidate.typicalWaitTime) {
      const waitRank = WAIT_TIME_ORDER[candidate.typicalWaitTime] ?? 4;
      score = Math.max(score, clamp01((5 - waitRank) / 4));
    }
    if (
      (preference === 'work_friendly' ||
        preference === 'family_friendly' ||
        preference === 'generous_portions') &&
      candidate.verifiedTags?.includes(preference)
    ) {
      score = Math.max(score, 0.9);
    }
  }
  return score;
}

function compareNullableNumbers(
  a: number | undefined,
  b: number | undefined,
  direction: 'asc' | 'desc',
): number {
  if (a === undefined && b === undefined) return 0;
  if (a === undefined) return 1;
  if (b === undefined) return -1;
  return direction === 'asc' ? a - b : b - a;
}

function comparePrice(
  first: RankableAssistantCandidate,
  second: RankableAssistantCandidate,
  direction: 'asc' | 'desc',
): number {
  const firstExact = effectivePrice(first);
  const secondExact = effectivePrice(second);
  if (firstExact !== undefined && secondExact !== undefined) {
    return direction === 'asc' ? firstExact - secondExact : secondExact - firstExact;
  }
  if (firstExact !== undefined || secondExact !== undefined) {
    // No mezcla centavos con rangos 1..4: prioriza el candidato con precio exacto conocido.
    return firstExact !== undefined ? -1 : 1;
  }
  return compareNullableNumbers(first.priceRange, second.priceRange, direction);
}

function compareByClause(
  first: RankableAssistantCandidate,
  second: RankableAssistantCandidate,
  clause: QuerySpecSortClause,
  softAspect: QuerySpecReviewAspect | undefined,
): number {
  switch (clause.by) {
    case 'price':
      return comparePrice(first, second, clause.direction);
    case 'score':
      // RN-15 y RN-30: "el mejor" usa puntaje ajustado bayesiano.
      return clause.direction === 'asc'
        ? first.adjustedScore - second.adjustedScore
        : second.adjustedScore - first.adjustedScore;
    case 'distance':
      return compareNullableNumbers(first.distanceMeters, second.distanceMeters, clause.direction);
    case 'popularity':
      return compareNullableNumbers(
        first.recentReviews90d ?? 0,
        second.recentReviews90d ?? 0,
        clause.direction,
      );
    case 'novelty': {
      const firstVal = first.isNew ? 1 : 0;
      const secondVal = second.isNew ? 1 : 0;
      return clause.direction === 'asc' ? firstVal - secondVal : secondVal - firstVal;
    }
    case 'wait_time': {
      const firstWait = first.typicalWaitTime ? WAIT_TIME_ORDER[first.typicalWaitTime] : undefined;
      const secondWait = second.typicalWaitTime
        ? WAIT_TIME_ORDER[second.typicalWaitTime]
        : undefined;
      return compareNullableNumbers(firstWait, secondWait, clause.direction);
    }
    case 'aspect': {
      const aspect = clause.aspect ?? softAspect ?? 'food';
      return compareNullableNumbers(
        first.aspectScores?.[aspect] ?? undefined,
        second.aspectScores?.[aspect] ?? undefined,
        clause.direction,
      );
    }
    case 'relevance':
      return 0;
  }
}

function sortByExplicitClauses<T extends RankableAssistantCandidate>(
  candidates: readonly T[],
  clauses: readonly QuerySpecSortClause[],
  softAspect: QuerySpecReviewAspect | undefined,
): T[] {
  return candidates.toSorted((first, second) => {
    for (const clause of clauses) {
      const delta = compareByClause(first, second, clause, softAspect);
      if (delta !== 0) return delta;
    }
    return second.adjustedScore - first.adjustedScore || first.id.localeCompare(second.id);
  });
}

/**
 * Ordena candidatos en el servidor de forma determinista (`RN-15`, `RN-30`, `#332`, D8).
 * Si hay una cláusula explícita distinta de `relevance`, respeta la cadena de `sort`; si no,
 * aplica la suma ponderada de los 7 rasgos normalizados.
 */
export function rankAssistantCandidates<T extends RankableAssistantCandidate>(
  candidates: readonly T[],
  options: RankCandidatesOptions = {},
): T[] {
  if (candidates.length <= 1) return [...candidates];

  const primarySort = options.sort?.[0];
  const softAspect = resolveRequestedAspect(options.soft, options.sort);
  if (primarySort && primarySort.by !== 'relevance') {
    return sortByExplicitClauses(candidates, options.sort ?? [], softAspect);
  }

  const soft = options.soft ?? [];
  const weights = deriveRankingWeights(soft, options.near ?? false);
  const preferExpensive = soft.some((entry) => entry.preference === 'expensive');
  const preferReward = soft.some((entry) => entry.preference === 'reward');

  const prices = candidates
    .map(effectivePrice)
    .filter((price): price is number => price !== undefined);
  const minPrice = prices.length > 0 ? Math.min(...prices) : undefined;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : undefined;

  const scored = candidates.map((candidate, index) => {
    const relevance = clamp01(
      candidate.relevanceScore ??
        candidate.similarity ??
        (candidates.length - index) / candidates.length,
    );
    const adjustedScore = clamp01(candidate.adjustedScore / 5);
    const aspectScore = computeAspectFeature(candidate, softAspect, soft);
    const proximity =
      candidate.distanceMeters !== undefined
        ? clamp01(1 / (1 + candidate.distanceMeters / PROXIMITY_HALF_DECAY_METERS))
        : 0;
    const priceFit = priceRangeFit(
      candidate,
      preferExpensive,
      minPrice,
      maxPrice,
      options.maxPriceCents,
    );
    const popularity = clamp01(
      Math.log1p(candidate.recentReviews90d ?? 0) / Math.log1p(POPULARITY_CAP_REVIEWS),
    );
    const novelty = candidate.isNew ? 1 : 0;

    let total =
      weights.relevance * relevance +
      weights.adjustedScore * adjustedScore +
      weights.aspectScore * aspectScore +
      weights.proximity * proximity +
      weights.priceFit * priceFit +
      weights.popularity * popularity +
      weights.novelty * novelty;

    if (preferReward && candidate.hasReward) total += 0.08;

    return { candidate, total };
  });

  return scored
    .toSorted(
      (first, second) =>
        second.total - first.total ||
        second.candidate.adjustedScore - first.candidate.adjustedScore ||
        first.candidate.id.localeCompare(second.candidate.id),
    )
    .map(({ candidate }) => candidate);
}
