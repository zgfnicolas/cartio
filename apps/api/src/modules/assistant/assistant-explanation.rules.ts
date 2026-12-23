import {
  ASSISTANT_HIGHLIGHTS,
  type AssistantHighlight,
  type AssistantQuerySpec,
  type AssistantRecommendationCard,
  type AssistantSearchCriteria,
} from '@cartio/shared';
import { legacySortFromQuerySpec } from './assistant-query-understanding.rules.ts';

// Reglas puras de la explicación de cada respuesta (#277, #332). El modelo solo elige motivos de
// una lista cerrada; lo que se muestra lo decide el servidor con los datos de la evidencia (RN-30).

const MAX_HIGHLIGHTS = 4;

// Motivos que el propio plan implica aunque el modelo no los nombre: si se pidió "el más barato",
// el precio es un motivo.
function impliedByPlan(plan: AssistantQuerySpec | undefined): AssistantHighlight[] {
  if (!plan) return [];
  const { hard, soft } = plan;
  const sort = legacySortFromQuerySpec(plan);
  const primarySortBy = plan.sort[0]?.by;
  const softPreferences = new Set(soft.map((entry) => entry.preference));
  const implied: AssistantHighlight[] = [];

  if (
    sort === 'price_asc' ||
    sort === 'price_desc' ||
    hard.maxPriceCents !== undefined ||
    hard.minPriceCents !== undefined ||
    hard.maxSpendPerPersonCents !== undefined ||
    softPreferences.has('cheap')
  ) {
    implied.push('price');
  }
  if (sort === 'score' || hard.minScore !== undefined) implied.push('score');
  if (
    sort === 'distance' ||
    hard.near ||
    hard.placeSlug !== undefined ||
    softPreferences.has('near')
  ) {
    implied.push('distance');
  }
  if (hard.openNow === true) implied.push('open_now');
  if ((hard.dietaryTags?.length ?? 0) > 0) implied.push('dietary');
  if (
    hard.minAspectScore?.aspect === 'ambience' ||
    softPreferences.has('good_ambience') ||
    softPreferences.has('quiet')
  ) {
    implied.push('ambience');
  }
  if (hard.minAspectScore?.aspect === 'service' || softPreferences.has('good_service')) {
    implied.push('service');
  }
  if (
    hard.maxWaitTime !== undefined ||
    primarySortBy === 'wait_time' ||
    softPreferences.has('fast')
  ) {
    implied.push('speed');
  }
  if (hard.minAspectScore?.aspect === 'valueForMoney' || softPreferences.has('good_value')) {
    implied.push('value');
  }
  if (softPreferences.has('generous_portions')) implied.push('portions');
  if (hard.occasion === 'family' || softPreferences.has('family_friendly')) {
    implied.push('family');
  }
  if (hard.occasion === 'work' || softPreferences.has('work_friendly')) {
    implied.push('work');
  }
  if (plan.target === 'reward' || hard.hasReward === true || softPreferences.has('reward')) {
    implied.push('reward');
  }
  if (primarySortBy === 'popularity' || softPreferences.has('popular')) {
    implied.push('popular');
  }
  if (hard.isNew === true || primarySortBy === 'novelty' || softPreferences.has('new')) {
    implied.push('new');
  }

  return implied;
}

// Un motivo se muestra solo si hay un dato verificado en la tarjeta que lo respalde. `match` es la
// excepción: es la coincidencia con lo pedido, que ya resolvió la búsqueda y no tiene otro dato.
// formatHighlights (apps/web/src/lib/assistant/assistant-explanation.ts) repite estas condiciones
// como defensa en profundidad: tienen que ir parejas.
function hasEvidence(highlight: AssistantHighlight, card: AssistantRecommendationCard): boolean {
  switch (highlight) {
    case 'price':
      return card.menuItem !== undefined;
    case 'score':
      return card.averageScore !== undefined && card.averageScore !== null && card.isNew !== true;
    case 'reviews':
      return card.reviews.length > 0;
    case 'open_now':
      return card.openNow === true;
    case 'distance':
      return card.distanceMeters !== undefined;
    case 'match':
      return true;
    case 'dietary':
      // RN-30: si la tarjeta cita un plato puntual, su dieta sale solo de sus etiquetas; nunca de otros platos del comercio.
      if (card.menuItem !== undefined) {
        return (card.menuItem.tags?.length ?? 0) > 0;
      }
      return (card.signals?.dietaryTags?.length ?? 0) > 0;
    case 'ambience':
      return (card.signals?.ambienceScore ?? 0) >= 4;
    case 'service':
      return (card.signals?.serviceScore ?? 0) >= 4;
    case 'speed':
      return (
        card.signals?.typicalWaitTime === 'under_10' ||
        card.signals?.typicalWaitTime === 'from_10_to_20'
      );
    case 'value':
      return (card.signals?.valueScore ?? 0) >= 4;
    case 'portions':
      return card.signals?.verifiedTags?.includes('generous_portions') === true;
    case 'family':
      return card.signals?.verifiedTags?.includes('family_friendly') === true;
    case 'work':
      return card.signals?.verifiedTags?.includes('work_friendly') === true;
    case 'reward':
      return (
        card.signals?.featuredReward !== undefined || card.signals?.stampProgress !== undefined
      );
    case 'popular':
      return (card.signals?.recentReviews90d ?? 0) >= 5;
    case 'new':
      return card.isNew === true;
  }
}

/**
 * Motivos de una tarjeta: los que eligió el modelo más los que implica el plan, solo si tienen
 * datos que los respalden, en un orden fijo y hasta cuatro.
 */
export function cardHighlights(
  card: AssistantRecommendationCard,
  modelReasons: readonly AssistantHighlight[],
  plan?: AssistantQuerySpec,
): AssistantHighlight[] {
  const wanted = new Set<AssistantHighlight>([...modelReasons, ...impliedByPlan(plan)]);
  return ASSISTANT_HIGHLIGHTS.filter(
    (highlight) => wanted.has(highlight) && hasEvidence(highlight, card),
  ).slice(0, MAX_HIGHLIGHTS);
}

function criteriaSortFromPlan(
  plan: AssistantQuerySpec,
  isDish: boolean,
): AssistantSearchCriteria['sort'] | undefined {
  const primary = plan.sort[0];
  if (primary) {
    switch (primary.by) {
      case 'price':
        return isDish ? (primary.direction === 'asc' ? 'price_asc' : 'price_desc') : undefined;
      case 'score':
      case 'distance':
      case 'popularity':
      case 'novelty':
      case 'wait_time':
        return primary.by;
      case 'relevance':
      case 'aspect':
        return undefined;
    }
  }
  const legacySort = legacySortFromQuerySpec(plan);
  if (
    legacySort === 'relevance' ||
    (!isDish && (legacySort === 'price_asc' || legacySort === 'price_desc'))
  ) {
    return undefined;
  }
  return legacySort;
}

/**
 * Criterios con los que se buscó, para mostrarlos arriba de la lista. Salen de la especificación ya
 * validada y solo llevan valores cerrados o numéricos: palabras y categorías no viajan (RN-30).
 * Solo informa lo que el servidor aplicó de verdad: una búsqueda de reseñas o de un comercio puntual
 * no aplica filtros, y el precio solo cuenta para los platos (querySpecToToolCall).
 */
export function planCriteria(
  plan: AssistantQuerySpec | undefined,
): AssistantSearchCriteria | undefined {
  if (!plan || plan.target === 'out_of_scope') return undefined;
  if (plan.target === 'review_insight') return { kind: 'reviews' };
  if (plan.target === 'merchant_info') return { kind: 'merchant_info' };

  const { hard } = plan;
  if (plan.target === 'reward') {
    return {
      kind: 'reward',
      ...(hard.types?.[0] !== undefined && { type: hard.types[0] }),
    };
  }
  if (plan.target === 'compare') {
    const resolvedMerchantIds = new Set(
      plan.entities
        .filter((entity) => entity.kind === 'merchant' && entity.resolvedId !== undefined)
        .map((entity) => entity.resolvedId),
    );
    if (resolvedMerchantIds.size >= 2 && resolvedMerchantIds.size <= 4) {
      return { kind: 'compare' };
    }
  }

  const isDish = plan.target === 'dish';
  const kind: AssistantSearchCriteria['kind'] = isDish
    ? 'dish'
    : plan.target === 'compare'
      ? 'compare'
      : 'merchant';
  const sort = criteriaSortFromPlan(plan, isDish);
  // El lugar se informa con el nombre que sale del catálogo, nunca con el texto del modelo.
  const placeName =
    hard.placeSlug === undefined
      ? undefined
      : plan.entities.find(
          (entity) =>
            entity.kind === 'place' &&
            entity.resolvedName !== undefined &&
            (hard.placeId === undefined || entity.resolvedId === hard.placeId),
        )?.resolvedName;
  const place =
    hard.placeSlug !== undefined && placeName !== undefined
      ? { slug: hard.placeSlug, name: placeName }
      : undefined;
  return {
    kind,
    ...(isDish && hard.maxPriceCents !== undefined && { maxPriceCents: hard.maxPriceCents }),
    ...(isDish && hard.minPriceCents !== undefined && { minPriceCents: hard.minPriceCents }),
    ...(!isDish &&
      hard.maxSpendPerPersonCents !== undefined && {
        maxSpendPerPersonCents: hard.maxSpendPerPersonCents,
      }),
    ...(hard.priceRanges !== undefined && { priceRanges: hard.priceRanges }),
    ...(hard.minScore !== undefined && { minScore: hard.minScore }),
    ...(hard.types?.[0] !== undefined && { type: hard.types[0] }),
    ...(hard.dietaryTags !== undefined && { dietaryTags: hard.dietaryTags }),
    ...(isDish &&
      plan.exclude.dietaryTags !== undefined && { excludeDietaryTags: plan.exclude.dietaryTags }),
    ...(plan.exclude.types !== undefined && { excludeTypes: plan.exclude.types }),
    ...(place && { place }),
    ...(hard.services !== undefined && { services: hard.services }),
    ...(hard.paymentMethods !== undefined && { paymentMethods: hard.paymentMethods }),
    ...(hard.openNow === true && { openNow: true }),
    ...(hard.at !== undefined && { at: hard.at }),
    ...(hard.near && { near: true }),
    ...(!isDish && hard.hasReward !== undefined && { hasReward: hard.hasReward }),
    ...(!isDish && hard.isNew !== undefined && { isNew: hard.isNew }),
    ...(!isDish && hard.occasion !== undefined && { occasion: hard.occasion }),
    ...(!isDish && hard.mealTime !== undefined && { mealTime: hard.mealTime }),
    ...(!isDish && hard.serviceMode !== undefined && { serviceMode: hard.serviceMode }),
    ...(!isDish && hard.maxWaitTime !== undefined && { maxWaitTime: hard.maxWaitTime }),
    ...(sort && { sort }),
  };
}
