import {
  assistantClarificationDataSchema,
  type AssistantAppliedFact,
  type AssistantAppliedPreference,
  type AssistantQuerySpec,
  type AssistantRecommendationCard,
  type AssistantRecommendationSignals,
  type AssistantRelaxedConstraint,
  type AssistantStreamEvent,
} from '@cartio/shared';
import { validateClarificationQuestion } from './assistant-clarification.rules.ts';
import { cardHighlights, planCriteria } from './assistant-explanation.rules.ts';
import type { PlannedQuerySpecClarification } from './assistant-query-understanding.rules.ts';
import {
  rankAssistantCandidates,
  type RankableAssistantCandidate,
} from './assistant-ranking.rules.ts';
import type { AssistantModelAnswer } from './assistant-answer.schema.ts';
import type {
  AssistantMerchantProfile,
  AssistantMerchantResult,
  AssistantMenuItemResult,
  AssistantReviewResult,
  AssistantRewardResult,
  AssistantStampCardResult,
  AssistantToolExecution,
} from './assistant-tools.ts';

const REPLY_MESSAGE = 'Soy la IA de Cartio. Encontré estas opciones para vos.';
const ABSTENTION_MESSAGE = 'No encontré eso en Cartio';
const LOCATION_REQUIRED_MESSAGE = 'Necesito tu ubicación para buscar cerca tuyo';
const NO_PERSONAL_DATA_MESSAGE = 'Todavía no tenés comercios favoritos ni sellos en Cartio';
// Texto fijo del servidor: lo relajado nunca se presenta como si cumpliera lo pedido (#333, RN-30).
const RELAXED_REPLY_MESSAGE = 'No encontré todo lo que pediste. Esto es lo más cercano.';

type MerchantEvidence = Omit<AssistantRecommendationCard, 'menuItem' | 'reviews'>;
type MenuItemEvidence = {
  merchantId: string;
  card: NonNullable<AssistantRecommendationCard['menuItem']>;
};

type Evidence = {
  merchants: Map<string, MerchantEvidence>;
  menuItems: Map<string, MenuItemEvidence>;
  reviews: Map<string, AssistantReviewResult>;
};

export type AssistantClarification = Extract<
  AssistantStreamEvent,
  { event: 'clarification' }
>['data'];

export type AssistantPresentation =
  | {
      event: 'reply';
      data: Extract<AssistantStreamEvent, { event: 'reply' }>['data'];
      /** Se descartó alguna recomendación por citar evidencia que no existe (#277). */
      invalidCitations: boolean;
      discardedRecommendations: number;
      /** El modelo se abstuvo y las tarjetas salen de la búsqueda del servidor (#360). Interno: no va al cliente. */
      answeredByServer?: true;
    }
  | {
      event: 'abstention';
      data: Extract<AssistantStreamEvent, { event: 'abstention' }>['data'];
      invalidCitations: boolean;
      discardedRecommendations: number;
    }
  | {
      event: 'clarification';
      data: AssistantClarification;
      invalidCitations: false;
      discardedRecommendations: 0;
      /** Por qué se descartó la pregunta libre del modelo (se usa la cerrada); nunca lleva el texto (RN-42). */
      questionRejection?: 'length' | 'format' | 'personal_data' | 'forbidden';
    };

function merchantEvidenceFromSearch(result: AssistantMerchantResult): MerchantEvidence {
  return {
    merchantId: result.merchantId,
    slug: result.slug,
    name: result.name,
    href: `/comercios/${encodeURIComponent(result.slug)}`,
    typeSlug: result.typeSlug,
    averageScore: result.averageScore,
    reviewCount: result.reviewCount,
    adjustedScore: result.adjustedScore,
    isNew: result.isNew,
    openNow: result.openNow,
    ...(result.distanceMeters !== undefined && { distanceMeters: result.distanceMeters }),
    ...(result.signals && { signals: result.signals }),
  };
}

function merchantEvidenceFromMenu(result: AssistantMenuItemResult): MerchantEvidence {
  return {
    merchantId: result.merchantId,
    slug: result.merchantSlug,
    name: result.merchantName,
    href: `/comercios/${encodeURIComponent(result.merchantSlug)}`,
    ...(result.merchant && {
      typeSlug: result.merchant.typeSlug,
      averageScore: result.merchant.averageScore,
      reviewCount: result.merchant.reviewCount,
      isNew: result.merchant.isNew,
      openNow: result.merchant.openNow,
    }),
    ...(result.distanceMeters !== undefined && { distanceMeters: result.distanceMeters }),
    ...(result.signals && { signals: result.signals }),
  };
}

function merchantEvidenceFromProfile(
  result: AssistantMerchantProfile,
  signals?: AssistantRecommendationSignals,
): MerchantEvidence {
  return {
    merchantId: result.merchantId,
    slug: result.slug,
    name: result.name,
    href: `/comercios/${encodeURIComponent(result.slug)}`,
    typeSlug: result.typeSlug,
    averageScore: result.averageScore,
    reviewCount: result.reviewCount,
    adjustedScore: result.adjustedScore,
    isNew: result.isNew,
    openNow: result.openNow,
    ...(result.distanceMeters !== undefined && { distanceMeters: result.distanceMeters }),
    ...(signals && { signals }),
  };
}

function merchantEvidenceFromReward(result: AssistantRewardResult): MerchantEvidence {
  return {
    merchantId: result.merchantId,
    slug: result.merchantSlug,
    name: result.merchantName,
    href: `/comercios/${encodeURIComponent(result.merchantSlug)}`,
    typeSlug: result.merchantTypeSlug,
    signals: {
      featuredReward: {
        name: result.name,
        stampCost: result.stampCost,
      },
    },
  };
}

// El cartón del propio cliente (#334, RN-06): perfil público y el avance hacia la recompensa más
// cercana. Los números salen del servidor; la web arma la frase (RN-30).
function merchantEvidenceFromStampCard(card: AssistantStampCardResult): MerchantEvidence {
  const nearest = card.rewards.reduce<AssistantStampCardResult['rewards'][number] | undefined>(
    (best, reward) =>
      best === undefined ||
      reward.stampsNeeded < best.stampsNeeded ||
      (reward.stampsNeeded === best.stampsNeeded && reward.stampCost < best.stampCost)
        ? reward
        : best,
    undefined,
  );
  return {
    merchantId: card.merchantId,
    slug: card.merchantSlug,
    name: card.merchantName,
    href: `/comercios/${encodeURIComponent(card.merchantSlug)}`,
    typeSlug: card.merchantTypeSlug,
    ...(nearest && {
      signals: {
        featuredReward: { name: nearest.name, stampCost: nearest.stampCost },
        stampProgress: {
          balance: card.balance,
          rewardName: nearest.name,
          stampsNeeded: nearest.stampsNeeded,
          expiringSoon: card.expiringSoon,
        },
      },
    }),
  };
}

function mergeSignals(
  existing: AssistantRecommendationSignals | undefined,
  incoming: AssistantRecommendationSignals | undefined,
): AssistantRecommendationSignals | undefined {
  if (!existing) return incoming;
  if (!incoming) return existing;
  return {
    ...existing,
    ...incoming,
    ...(existing.dietaryTags || incoming.dietaryTags
      ? {
          dietaryTags: [
            ...new Set([...(existing.dietaryTags ?? []), ...(incoming.dietaryTags ?? [])]),
          ],
        }
      : {}),
    ...(existing.verifiedTags || incoming.verifiedTags
      ? {
          verifiedTags: [
            ...new Set([...(existing.verifiedTags ?? []), ...(incoming.verifiedTags ?? [])]),
          ],
        }
      : {}),
    ...(incoming.featuredReward || existing.featuredReward
      ? { featuredReward: incoming.featuredReward ?? existing.featuredReward }
      : {}),
  };
}

function addMerchant(evidence: Evidence, merchant: MerchantEvidence): void {
  const previous = evidence.merchants.get(merchant.merchantId);
  const mergedSignals = mergeSignals(previous?.signals, merchant.signals);
  evidence.merchants.set(merchant.merchantId, {
    ...previous,
    ...merchant,
    ...(mergedSignals && { signals: mergedSignals }),
  });
}

function menuItemCard(
  result: AssistantMenuItemResult,
): NonNullable<AssistantRecommendationCard['menuItem']> {
  return {
    menuItemId: result.menuItemId,
    ...(result.categoryName !== undefined && { categoryName: result.categoryName }),
    name: result.name,
    description: result.description,
    priceCents: result.priceCents,
    ...(result.tags && result.tags.length > 0 && { tags: result.tags }),
    averageScore: result.averageScore,
    reviewCount: result.reviewCount,
    adjustedScore: result.adjustedScore,
  };
}

function collectEvidence(toolResults: readonly AssistantToolExecution[]): Evidence {
  const evidence: Evidence = {
    merchants: new Map(),
    menuItems: new Map(),
    reviews: new Map(),
  };

  for (const execution of toolResults) {
    if (!execution.ok) continue;
    switch (execution.tool) {
      case 'search_merchants':
      case 'my_favorites':
        for (const result of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromSearch(result));
        }
        break;
      case 'search_dishes':
        for (const result of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromMenu(result));
          evidence.menuItems.set(result.menuItemId, {
            merchantId: result.merchantId,
            card: menuItemCard(result),
          });
        }
        break;
      case 'search_review_insights':
        for (const result of execution.result.results) {
          evidence.reviews.set(result.reviewId, result);
        }
        break;
      case 'get_merchant_details':
        if (execution.result.result) {
          const details = execution.result.result;
          addMerchant(evidence, merchantEvidenceFromProfile(details, details.signals));
          for (const item of details.menuItems) {
            evidence.menuItems.set(item.menuItemId, {
              merchantId: details.merchantId,
              card: {
                menuItemId: item.menuItemId,
                categoryName: item.categoryName,
                name: item.name,
                description: item.description,
                priceCents: item.priceCents,
                ...(item.tags.length > 0 && { tags: item.tags }),
                averageScore: item.averageScore,
                reviewCount: item.reviewCount,
                adjustedScore: item.adjustedScore,
              },
            });
          }
        }
        break;
      case 'get_menu':
        if (execution.result.result) {
          const { merchantId, menuItems } = execution.result.result;
          for (const item of menuItems) {
            evidence.menuItems.set(item.menuItemId, {
              merchantId,
              card: {
                menuItemId: item.menuItemId,
                categoryName: item.categoryName,
                name: item.name,
                description: item.description,
                priceCents: item.priceCents,
                ...(item.tags.length > 0 && { tags: item.tags }),
                averageScore: item.averageScore,
                reviewCount: item.reviewCount,
                adjustedScore: item.adjustedScore,
              },
            });
          }
        }
        break;
      case 'compare_merchants':
        for (const compared of execution.result.merchants) {
          addMerchant(evidence, merchantEvidenceFromProfile(compared.profile, compared.signals));
        }
        break;
      case 'find_rewards':
        for (const reward of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromReward(reward));
          if (!evidence.menuItems.has(reward.menuItemId)) {
            evidence.menuItems.set(reward.menuItemId, {
              merchantId: reward.merchantId,
              card: {
                menuItemId: reward.menuItemId,
                categoryName: reward.categoryName,
                name: reward.menuItemName,
                description: null,
                priceCents: reward.menuItemPriceCents,
                averageScore: reward.menuItemAverageScore ?? null,
                reviewCount: reward.menuItemReviewCount ?? 0,
                adjustedScore: reward.menuItemAdjustedScore ?? 0,
              },
            });
          }
        }
        break;
      case 'my_stamps':
        for (const card of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromStampCard(card));
        }
        break;
      case 'resolve_place':
      case 'list_vocabulary':
        break;
    }
  }

  return evidence;
}

// Arma la tarjeta o devuelve `undefined` si alguna cita no está en la evidencia. Solo marca como
// vistos el plato y las reseñas cuando la recomendación entera es válida: una descartada no debe
// bloquear a las que siguen (#277).
function makeCard(
  recommendation: AssistantModelAnswer['recommendations'][number],
  evidence: Evidence,
  seenMenuItems: Set<string>,
  seenReviews: Set<string>,
): AssistantRecommendationCard | undefined {
  const merchant = evidence.merchants.get(recommendation.merchantId);
  if (!merchant) return undefined;

  let menuItem: AssistantRecommendationCard['menuItem'];
  if (recommendation.menuItemId) {
    const found = evidence.menuItems.get(recommendation.menuItemId);
    if (!found || found.merchantId !== recommendation.merchantId) return undefined;
    if (seenMenuItems.has(recommendation.menuItemId)) return undefined;
    menuItem = found.card;
  }

  const reviews: NonNullable<AssistantRecommendationCard['reviews']> = [];
  const ownReviews = new Set<string>();
  for (const reviewId of recommendation.reviewIds) {
    const review = evidence.reviews.get(reviewId);
    if (
      !review ||
      review.merchantId !== recommendation.merchantId ||
      seenReviews.has(reviewId) ||
      ownReviews.has(reviewId)
    ) {
      return undefined;
    }
    ownReviews.add(reviewId);
    reviews.push({
      reviewId: review.reviewId,
      title: review.title,
      excerpt: review.excerpt,
      overall: review.overall,
    });
  }

  if (recommendation.menuItemId) seenMenuItems.add(recommendation.menuItemId);
  for (const reviewId of ownReviews) seenReviews.add(reviewId);
  return { ...merchant, ...(menuItem && { menuItem }), reviews };
}

function recommendationScore(card: AssistantRecommendationCard): number {
  return card.menuItem?.adjustedScore ?? card.adjustedScore ?? 0;
}

type RankedCardCandidate = RankableAssistantCandidate & { card: AssistantRecommendationCard };

function toRankedCandidate(card: AssistantRecommendationCard): RankedCardCandidate {
  const aspectScores: RankableAssistantCandidate['aspectScores'] = {};
  if (card.signals?.ambienceScore !== undefined) aspectScores.ambience = card.signals.ambienceScore;
  if (card.signals?.serviceScore !== undefined) aspectScores.service = card.signals.serviceScore;
  if (card.signals?.valueScore !== undefined) aspectScores.valueForMoney = card.signals.valueScore;

  return {
    id: card.merchantId,
    adjustedScore: recommendationScore(card),
    isNew: card.isNew,
    priceCents: card.menuItem?.priceCents,
    distanceMeters: card.distanceMeters,
    aspectScores: Object.keys(aspectScores).length > 0 ? aspectScores : undefined,
    recentReviews90d: card.signals?.recentReviews90d,
    typicalWaitTime: card.signals?.typicalWaitTime,
    hasReward: card.signals?.featuredReward !== undefined,
    verifiedTags: card.signals?.verifiedTags,
    card,
  };
}

function sortCardsWithPlan(
  cards: AssistantRecommendationCard[],
  plan: AssistantQuerySpec,
): AssistantRecommendationCard[] {
  const primary = plan.sort[0];
  const hasExplicitSort = primary !== undefined && primary.by !== 'relevance';
  if (!hasExplicitSort && !plan.hard.near && plan.soft.length === 0) {
    return cards;
  }
  const sort =
    plan.sort.length > 0
      ? plan.sort
      : plan.hard.near
        ? [{ by: 'distance' as const, direction: 'asc' as const }]
        : undefined;
  return rankAssistantCandidates(cards.map(toRankedCandidate), {
    sort,
    soft: plan.soft,
    near: plan.hard.near,
    maxPriceCents: plan.hard.maxPriceCents,
  }).map(({ card }) => card);
}

// Respaldo cuando no hay plan válido de la pregunta (#276): con plan, el orden lo decide el plan.
function shouldRankByScore(question: string): boolean {
  return /\b(?:mejor(?:es)?|más puntuad[oa]s?)\b/iu.test(question);
}

function hasLocationUnavailable(toolResults: readonly AssistantToolExecution[]): boolean {
  return toolResults.some(
    (execution) => !execution.ok && execution.error === 'location_unavailable',
  );
}

function hasNoPersonalData(toolResults: readonly AssistantToolExecution[]): boolean {
  return toolResults.some((execution) => !execution.ok && execution.error === 'no_personal_data');
}

const MAX_SERVER_RECOMMENDATIONS = 3;
// Entidades que se nombran con texto y pueden no existir; `place` es un filtro de zona, no un nombre.
const NAMED_ENTITY_KINDS = new Set<string>(['merchant', 'dish', 'category']);

type ServerCandidate = {
  merchantId: string;
  menuItemId?: string;
  texts: (string | null | undefined)[];
};

function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

const MIN_INNER_STEM_LENGTH = 5;

/** Palabras sin tildes ni mayúsculas, separadas por un espacio y con uno adelante. */
function toWords(text: string): string {
  const words = normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0);
  return ` ${words.join(' ')}`;
}

/**
 * Alguno de los términos aparece en los textos del resultado, sin tildes ni mayúsculas y en singular o
 * plural. Una raíz corta tiene que empezar una palabra ("sal" no coincide con "ensalada"); desde
 * `MIN_INNER_STEM_LENGTH` letras también vale dentro de una ("pizza" coincide con "Prepizza", #360).
 */
function matchesTerms(texts: ServerCandidate['texts'], terms: readonly string[]): boolean {
  const haystack = toWords(texts.filter((text) => text).join(' '));
  return terms.some((term) => {
    const base = toWords(term).trimStart();
    const stems = [base, base.replace(/es$/u, ''), base.replace(/s$/u, '')].filter(
      (stem) => stem.length >= 3,
    );
    return stems.some((stem) =>
      haystack.includes(stem.length >= MIN_INNER_STEM_LENGTH ? stem : ` ${stem}`),
    );
  });
}

/** Resultados de una herramienta de recomendación; `undefined` para cualquier otra. */
function toServerCandidates(execution: AssistantToolExecution): ServerCandidate[] | undefined {
  if (!execution.ok) return undefined;
  switch (execution.tool) {
    case 'search_dishes':
      return execution.result.results.map((dish) => ({
        merchantId: dish.merchantId,
        menuItemId: dish.menuItemId,
        texts: [dish.name, dish.categoryName, dish.description, dish.merchantName],
      }));
    case 'search_merchants':
    case 'my_favorites':
      return execution.result.results.map((merchant) => ({
        merchantId: merchant.merchantId,
        texts: [merchant.name],
      }));
    case 'my_stamps':
      return execution.result.results.map((card) => ({
        merchantId: card.merchantId,
        texts: [card.merchantName],
      }));
    case 'find_rewards':
      return execution.result.results.map((reward) => ({
        merchantId: reward.merchantId,
        texts: [reward.name, reward.menuItemName, reward.categoryName, reward.merchantName],
      }));
    default:
      return undefined;
  }
}

function hasHardCriterion(value: unknown): boolean {
  if (value === undefined || value === false || value === 'all') return false;
  return !Array.isArray(value) || value.length > 0;
}

/** Un plan sin ningún criterio no filtra nada: sus resultados no responden a lo pedido. */
function hasCriterion(plan: AssistantQuerySpec): boolean {
  return (
    plan.keywords.length > 0 ||
    plan.entities.length > 0 ||
    Object.values(plan.hard).some(hasHardCriterion) ||
    // #360: "algo que no sea helado" también acota lo pedido.
    Object.values(plan.exclude).some(hasHardCriterion)
  );
}

/**
 * RN-30 (#360): el modelo se abstuvo aunque la última búsqueda que ejecutó el servidor trajo resultados.
 * Esos resultados ya cumplen los filtros duros del plan (SQL) y vienen ordenados por el ranking del
 * servidor (#332), así que se recomiendan hasta 3, sin datos fuera de ellos. Guardas:
 * - el plan tiene que traer al menos un criterio (un filtro, una exclusión, una palabra clave o una entidad);
 * - con palabras clave, solo cuentan los resultados que las contienen;
 * - con un comercio, plato o categoría nombrados, solo los que nombran a alguno.
 * La búsqueda es híbrida y puede devolver vecinos semánticos de algo que no existe en el catálogo.
 */
function serverRecommendations(
  toolResults: readonly AssistantToolExecution[],
  plan: AssistantQuerySpec,
): AssistantModelAnswer['recommendations'] {
  if (!hasCriterion(plan)) return [];
  const candidates = toolResults
    .map(toServerCandidates)
    .findLast((found): found is ServerCandidate[] => found !== undefined);
  if (!candidates) return [];
  const entityTerms = plan.entities
    .filter((entity) => NAMED_ENTITY_KINDS.has(entity.kind))
    .map((entity) => entity.resolvedName ?? entity.text);
  const merchants = new Set<string>();
  const recommendations: AssistantModelAnswer['recommendations'] = [];
  for (const candidate of candidates) {
    if (recommendations.length >= MAX_SERVER_RECOMMENDATIONS) break;
    if (merchants.has(candidate.merchantId)) continue;
    if (plan.keywords.length > 0 && !matchesTerms(candidate.texts, plan.keywords)) continue;
    if (entityTerms.length > 0 && !matchesTerms(candidate.texts, entityTerms)) continue;
    merchants.add(candidate.merchantId);
    recommendations.push({
      merchantId: candidate.merchantId,
      ...(candidate.menuItemId && { menuItemId: candidate.menuItemId }),
      reviewIds: [],
      reasons: ['match'],
    });
  }
  return recommendations;
}

function abstention(discardedRecommendations: number): AssistantPresentation {
  return {
    event: 'abstention',
    data: { message: ABSTENTION_MESSAGE },
    invalidCitations: discardedRecommendations > 0,
    discardedRecommendations,
  };
}

/** Suma las consultas que le quedan al cliente al evento terminal, sin perder el tipo de cada evento (RN-31). */
export function withRemainingToday(
  presentation: AssistantPresentation,
  remainingToday: number,
): AssistantPresentation {
  switch (presentation.event) {
    case 'reply':
      return { ...presentation, data: { ...presentation.data, remainingToday } };
    case 'abstention':
      return { ...presentation, data: { ...presentation.data, remainingToday } };
    case 'clarification':
      return { ...presentation, data: { ...presentation.data, remainingToday } };
  }
}

export function buildAssistantPresentation({
  question,
  answer,
  toolResults,
  plan,
  clarification,
  relaxed,
  redactionExceptions = [],
  appliedPreferences,
  appliedFacts,
}: {
  question: string;
  answer: AssistantModelAnswer;
  toolResults: readonly AssistantToolExecution[];
  plan?: AssistantQuerySpec | undefined;
  /** Repregunta del bucle (#278, #333): las opciones salen del servidor; la pregunta libre es del modelo. */
  clarification?: PlannedQuerySpecClarification | undefined;
  /** Restricciones que el servidor sacó para encontrar algo (#333); `plan` ya viene sin ellas. */
  relaxed?: readonly AssistantRelaxedConstraint[] | undefined;
  /** Nombres del catálogo que el anonimizador no tacha al revisar la pregunta libre (RN-42). */
  redactionExceptions?: readonly string[];
  /** Preferencias de la memoria que el servidor aplicó (RN-43): la web dice "Tuve en cuenta que …". */
  appliedPreferences?: readonly AssistantAppliedPreference[] | undefined;
  /** Datos libres de la memoria que el modelo usó (RN-43, #328): la web dice "Tuve en cuenta lo que me contaste". */
  appliedFacts?: readonly AssistantAppliedFact[] | undefined;
}): AssistantPresentation {
  if (clarification) {
    // La pregunta libre la escribió el modelo: solo sale si pasa el filtro de salida (RN-30, RN-42).
    const verdict = validateClarificationQuestion(clarification.question, redactionExceptions);
    const closed = { ...clarification };
    delete closed.question;
    // Defensa: lo que sale al cliente pasa por el esquema, que valida cada opción.
    const validClarification = assistantClarificationDataSchema.safeParse({
      ...closed,
      ...(verdict?.ok && { question: verdict.question }),
    });
    if (validClarification.success) {
      return {
        event: 'clarification',
        data: validClarification.data,
        invalidCitations: false,
        discardedRecommendations: 0,
        ...(verdict && !verdict.ok && { questionRejection: verdict.reason }),
      };
    }
  }
  // RN-30: si la búsqueda falló por falta de ubicación, explicamos el motivo con texto fijo del servidor.
  if (!answer.answerable) {
    if (hasLocationUnavailable(toolResults)) {
      return {
        event: 'abstention',
        data: { message: LOCATION_REQUIRED_MESSAGE, reason: 'location_required' },
        invalidCitations: false,
        discardedRecommendations: 0,
      };
    }
    // #334: texto fijo del servidor; no depende de lo que diga el modelo.
    if (hasNoPersonalData(toolResults)) {
      return {
        event: 'abstention',
        data: { message: NO_PERSONAL_DATA_MESSAGE, reason: 'no_personal_data' },
        invalidCitations: false,
        discardedRecommendations: 0,
      };
    }
  }

  const fromServer = !answer.answerable && plan ? serverRecommendations(toolResults, plan) : [];
  if (!answer.answerable && fromServer.length === 0) return abstention(0);
  const answeredByServer = !answer.answerable;
  const chosen = answeredByServer ? fromServer : answer.recommendations;

  const evidence = collectEvidence(toolResults);
  const merchantIds = new Set<string>();
  const seenMenuItems = new Set<string>();
  const seenReviews = new Set<string>();
  const recommendations: AssistantRecommendationCard[] = [];
  let discarded = 0;

  // RN-30: cada recomendación se valida por separado. La que cita evidencia inexistente, de otro
  // comercio o repetida se descarta sola; las válidas quedan (#277).
  for (const recommendation of chosen) {
    const card = merchantIds.has(recommendation.merchantId)
      ? undefined
      : makeCard(recommendation, evidence, seenMenuItems, seenReviews);
    if (!card) {
      discarded += 1;
      continue;
    }
    merchantIds.add(recommendation.merchantId);
    const highlights = cardHighlights(card, recommendation.reasons, plan);
    recommendations.push(highlights.length > 0 ? { ...card, highlights } : card);
  }
  if (recommendations.length === 0) return abstention(Math.max(discarded, 1));

  const ordered = plan
    ? sortCardsWithPlan(recommendations, plan)
    : shouldRankByScore(question)
      ? rankAssistantCandidates(recommendations.map(toRankedCandidate), {
          sort: [{ by: 'score', direction: 'desc' }],
        }).map(({ card }) => card)
      : recommendations;

  const criteria = planCriteria(plan);
  return {
    event: 'reply',
    data: {
      message: relaxed && relaxed.length > 0 ? RELAXED_REPLY_MESSAGE : REPLY_MESSAGE,
      recommendations: ordered,
      ...(criteria && { criteria }),
      ...(relaxed && relaxed.length > 0 && { relaxed: [...relaxed] }),
      ...(appliedPreferences &&
        appliedPreferences.length > 0 && { appliedPreferences: [...appliedPreferences] }),
      ...(appliedFacts && appliedFacts.length > 0 && { appliedFacts: [...appliedFacts] }),
    },
    invalidCitations: discarded > 0,
    discardedRecommendations: discarded,
    ...(answeredByServer && { answeredByServer: true as const }),
  };
}
