import type { AssistantRecommendationCard, AssistantStreamEvent } from '@cartio/shared';
import type { AssistantPlan } from './assistant-plan.schema.ts';
import type { AssistantModelAnswer } from './assistant-answer.schema.ts';
import type {
  AssistantMerchantProfile,
  AssistantMerchantResult,
  AssistantMenuItemResult,
  AssistantReviewResult,
  AssistantToolExecution,
} from './assistant-tools.ts';

const REPLY_MESSAGE = 'Soy la IA de Cartio. Encontré estas opciones para vos.';
const ABSTENTION_MESSAGE = 'No encontré eso en Cartio';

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

export type AssistantPresentation =
  | {
      event: 'reply';
      data: Extract<AssistantStreamEvent, { event: 'reply' }>['data'];
      invalidCitations: false;
    }
  | {
      event: 'abstention';
      data: Extract<AssistantStreamEvent, { event: 'abstention' }>['data'];
      invalidCitations: boolean;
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
  };
}

function merchantEvidenceFromProfile(result: AssistantMerchantProfile): MerchantEvidence {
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
  };
}

function addMerchant(evidence: Evidence, merchant: MerchantEvidence): void {
  evidence.merchants.set(merchant.merchantId, {
    ...evidence.merchants.get(merchant.merchantId),
    ...merchant,
  });
}

function menuItemCard(
  result: AssistantMenuItemResult,
): NonNullable<AssistantRecommendationCard['menuItem']> {
  return {
    menuItemId: result.menuItemId,
    name: result.name,
    description: result.description,
    priceCents: result.priceCents,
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
        for (const result of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromSearch(result));
        }
        break;
      case 'search_menu_items':
        for (const result of execution.result.results) {
          addMerchant(evidence, merchantEvidenceFromMenu(result));
          evidence.menuItems.set(result.menuItemId, {
            merchantId: result.merchantId,
            card: menuItemCard(result),
          });
        }
        break;
      case 'search_reviews':
        for (const result of execution.result.results) {
          evidence.reviews.set(result.reviewId, result);
        }
        break;
      case 'get_merchant':
        if (execution.result.result) {
          const { menuItems, ...profile } = execution.result.result;
          addMerchant(evidence, merchantEvidenceFromProfile(profile));
          for (const item of menuItems) {
            evidence.menuItems.set(item.menuItemId, {
              merchantId: profile.merchantId,
              card: {
                menuItemId: item.menuItemId,
                categoryName: item.categoryName,
                name: item.name,
                description: item.description,
                priceCents: item.priceCents,
                averageScore: item.averageScore,
                reviewCount: item.reviewCount,
                adjustedScore: item.adjustedScore,
              },
            });
          }
        }
        break;
    }
  }

  return evidence;
}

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
    seenMenuItems.add(recommendation.menuItemId);
    menuItem = found.card;
  }

  const reviews: NonNullable<AssistantRecommendationCard['reviews']> = [];
  for (const reviewId of recommendation.reviewIds) {
    const review = evidence.reviews.get(reviewId);
    if (!review || review.merchantId !== recommendation.merchantId || seenReviews.has(reviewId)) {
      return undefined;
    }
    seenReviews.add(reviewId);
    reviews.push({
      reviewId: review.reviewId,
      title: review.title,
      excerpt: review.excerpt,
      overall: review.overall,
    });
  }

  return { ...merchant, ...(menuItem && { menuItem }), reviews };
}

function recommendationScore(card: AssistantRecommendationCard): number {
  return card.menuItem?.adjustedScore ?? card.adjustedScore ?? 0;
}

type PlanSort = AssistantPlan['sort'];

const byMerchantId = (first: AssistantRecommendationCard, second: AssistantRecommendationCard) =>
  first.merchantId.localeCompare(second.merchantId);

// Ordena las tarjetas según lo que pidió la pregunta. "relevance" y "distance" respetan el orden
// del modelo: la relevancia ya la resolvió la búsqueda y la distancia no viaja en la tarjeta.
function sortCards(cards: AssistantRecommendationCard[], sort: PlanSort): void {
  const price = (card: AssistantRecommendationCard, missing: number) =>
    card.menuItem?.priceCents ?? missing;
  if (sort === 'score') {
    cards.sort(
      (first, second) =>
        recommendationScore(second) - recommendationScore(first) || byMerchantId(first, second),
    );
  } else if (sort === 'price_asc') {
    cards.sort(
      (first, second) =>
        price(first, Infinity) - price(second, Infinity) || byMerchantId(first, second),
    );
  } else if (sort === 'price_desc') {
    cards.sort(
      (first, second) => price(second, -1) - price(first, -1) || byMerchantId(first, second),
    );
  }
}

// Respaldo cuando no hay plan válido de la pregunta (#276): con plan, el orden lo decide el plan.
function shouldRankByScore(question: string): boolean {
  return /\b(?:mejor(?:es)?|más puntuad[oa]s?)\b/iu.test(question);
}

function abstention(invalidCitations: boolean): AssistantPresentation {
  return {
    event: 'abstention',
    data: { message: ABSTENTION_MESSAGE },
    invalidCitations,
  };
}

export function buildAssistantPresentation({
  question,
  answer,
  toolResults,
  plan,
}: {
  question: string;
  answer: AssistantModelAnswer;
  toolResults: readonly AssistantToolExecution[];
  plan?: AssistantPlan | undefined;
}): AssistantPresentation {
  if (!answer.answerable) return abstention(false);

  const evidence = collectEvidence(toolResults);
  const merchantIds = new Set<string>();
  const seenMenuItems = new Set<string>();
  const seenReviews = new Set<string>();
  const recommendations: AssistantRecommendationCard[] = [];

  for (const recommendation of answer.recommendations) {
    if (merchantIds.has(recommendation.merchantId)) return abstention(true);
    merchantIds.add(recommendation.merchantId);
    const card = makeCard(recommendation, evidence, seenMenuItems, seenReviews);
    if (!card) return abstention(true);
    recommendations.push(card);
  }
  if (recommendations.length === 0) return abstention(true);

  if (plan) sortCards(recommendations, plan.sort);
  else if (shouldRankByScore(question)) sortCards(recommendations, 'score');

  return {
    event: 'reply',
    data: { message: REPLY_MESSAGE, recommendations },
    invalidCitations: false,
  };
}
