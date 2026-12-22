import {
  ASSISTANT_HIGHLIGHTS,
  type AssistantHighlight,
  type AssistantQuerySpec,
  type AssistantRecommendationCard,
  type AssistantSearchCriteria,
} from '@cartio/shared';
import { legacySortFromQuerySpec } from './assistant-query-understanding.rules.ts';

// Reglas puras de la explicación de cada respuesta (#277). El modelo solo elige motivos de una
// lista cerrada; lo que se muestra lo decide el servidor con los datos de la evidencia (RN-30).

const MAX_HIGHLIGHTS = 4;

// Motivos que el propio plan implica aunque el modelo no los nombre: si se pidió "el más barato",
// el precio es un motivo.
function impliedByPlan(plan: AssistantQuerySpec | undefined): AssistantHighlight[] {
  if (!plan) return [];
  const { hard } = plan;
  const sort = legacySortFromQuerySpec(plan);
  const implied: AssistantHighlight[] = [];
  if (
    sort === 'price_asc' ||
    sort === 'price_desc' ||
    hard.maxPriceCents !== undefined ||
    hard.minPriceCents !== undefined
  ) {
    implied.push('price');
  }
  if (sort === 'score' || hard.minScore !== undefined) implied.push('score');
  if (sort === 'distance' || hard.near) implied.push('distance');
  if (hard.openNow) implied.push('open_now');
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
  const isDish = plan.target === 'dish';
  const kind = isDish ? 'dish' : 'merchant';
  const legacySort = legacySortFromQuerySpec(plan);
  // Los platos se ordenan por precio; un comercio solo por puntaje o cercanía.
  const sort =
    legacySort === 'relevance' ||
    (!isDish && (legacySort === 'price_asc' || legacySort === 'price_desc'))
      ? undefined
      : legacySort;
  return {
    kind,
    ...(isDish && hard.maxPriceCents !== undefined && { maxPriceCents: hard.maxPriceCents }),
    ...(isDish && hard.minPriceCents !== undefined && { minPriceCents: hard.minPriceCents }),
    ...(hard.priceRanges !== undefined && { priceRanges: hard.priceRanges }),
    ...(hard.minScore !== undefined && { minScore: hard.minScore }),
    ...(hard.types?.[0] !== undefined && { type: hard.types[0] }),
    ...(hard.services !== undefined && { services: hard.services }),
    ...(hard.paymentMethods !== undefined && { paymentMethods: hard.paymentMethods }),
    ...(hard.openNow === true && { openNow: true }),
    ...(hard.at !== undefined && { at: hard.at }),
    ...(hard.near && { near: true }),
    ...(sort && { sort }),
  };
}
