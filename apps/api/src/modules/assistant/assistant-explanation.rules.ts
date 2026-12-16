import {
  ASSISTANT_HIGHLIGHTS,
  type AssistantHighlight,
  type AssistantRecommendationCard,
  type AssistantSearchCriteria,
} from '@cartio/shared';
import type { AssistantPlan } from './assistant-plan.schema.ts';

// Reglas puras de la explicación de cada respuesta (#277). El modelo solo elige motivos de una
// lista cerrada; lo que se muestra lo decide el servidor con los datos de la evidencia (RN-30).

const MAX_HIGHLIGHTS = 4;

// Motivos que el propio plan implica aunque el modelo no los nombre: si se pidió "el más barato",
// el precio es un motivo.
function impliedByPlan(plan: AssistantPlan | undefined): AssistantHighlight[] {
  if (!plan) return [];
  const { filters, sort } = plan;
  const implied: AssistantHighlight[] = [];
  if (
    sort === 'price_asc' ||
    sort === 'price_desc' ||
    filters.maxPriceCents !== undefined ||
    filters.minPriceCents !== undefined
  ) {
    implied.push('price');
  }
  if (sort === 'score' || filters.minScore !== undefined) implied.push('score');
  if (sort === 'distance' || plan.near) implied.push('distance');
  if (filters.openNow) implied.push('open_now');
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
  plan?: AssistantPlan,
): AssistantHighlight[] {
  const wanted = new Set<AssistantHighlight>([...modelReasons, ...impliedByPlan(plan)]);
  return ASSISTANT_HIGHLIGHTS.filter(
    (highlight) => wanted.has(highlight) && hasEvidence(highlight, card),
  ).slice(0, MAX_HIGHLIGHTS);
}

/**
 * Criterios con los que se buscó, para mostrarlos arriba de la lista. Salen del plan ya validado y
 * solo llevan valores cerrados o numéricos: `query` y `category` las escribió el modelo y no viajan.
 * Solo informa lo que el servidor aplicó de verdad: una búsqueda de reseñas o de un comercio puntual
 * no aplica filtros, y el precio solo cuenta para los platos (planToToolCall).
 */
export function planCriteria(plan: AssistantPlan | undefined): AssistantSearchCriteria | undefined {
  if (!plan || plan.intent === 'out_of_scope') return undefined;
  if (plan.intent === 'reviews' || plan.intent === 'merchant_info') return { kind: plan.intent };

  const { filters } = plan;
  const isDish = plan.intent === 'dish';
  // Los platos se ordenan por precio; un comercio solo por puntaje o cercanía.
  const sort =
    plan.sort === 'relevance' ||
    (!isDish && (plan.sort === 'price_asc' || plan.sort === 'price_desc'))
      ? undefined
      : plan.sort;
  return {
    kind: plan.intent,
    ...(isDish && filters.maxPriceCents !== undefined && { maxPriceCents: filters.maxPriceCents }),
    ...(isDish && filters.minPriceCents !== undefined && { minPriceCents: filters.minPriceCents }),
    ...(filters.priceRanges !== undefined && { priceRanges: filters.priceRanges }),
    ...(filters.minScore !== undefined && { minScore: filters.minScore }),
    ...(filters.type !== undefined && { type: filters.type }),
    ...(filters.services !== undefined && { services: filters.services }),
    ...(filters.paymentMethods !== undefined && { paymentMethods: filters.paymentMethods }),
    ...(filters.openNow === true && { openNow: true }),
    ...(filters.at !== undefined && { at: filters.at }),
    ...(plan.near && { near: true }),
    ...(sort && { sort }),
  };
}
