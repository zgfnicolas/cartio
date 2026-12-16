import type { AssistantRecommendationCard, AssistantSearchCriteria } from '@cartio/shared';

import { formatPriceRange } from '@/lib/merchant-labels';
import {
  DAY_OF_WEEK_LABELS,
  MERCHANT_PAYMENT_METHOD_LABELS,
  MERCHANT_SERVICE_LABELS,
  formatPriceArs,
  formatScore,
} from '@/lib/merchant-profile/format';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';

// El servidor manda códigos y filtros verificados, nunca frases (RN-30). Acá se arma el texto con
// los mismos formateadores que usa el resto de la web.

const SUBJECTS = {
  dish: 'platos',
  merchant: 'comercios',
  reviews: 'reseñas',
  merchant_info: 'un comercio',
} as const satisfies Record<AssistantSearchCriteria['kind'], string>;

// Plural de cada tipo: "Busqué heladerías", o "platos en heladerías" cuando se piden platos.
const TYPE_PLURALS = {
  restaurant: 'restaurantes',
  cafe: 'cafeterías',
  ice_cream_shop: 'heladerías',
  fast_food: 'locales de comida rápida',
  bakery: 'panaderías',
} as const satisfies Record<NonNullable<AssistantSearchCriteria['type']>, string>;

const SORT_PHRASES = {
  price_asc: 'ordenados del más barato al más caro',
  price_desc: 'ordenados del más caro al más barato',
  score: 'ordenados por puntaje',
  distance: 'ordenados por cercanía',
} as const satisfies Record<NonNullable<AssistantSearchCriteria['sort']>, string>;

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} y ${items.at(-1)}`;
}

function pricePhrase({
  minPriceCents,
  maxPriceCents,
}: AssistantSearchCriteria): string | undefined {
  if (minPriceCents !== undefined && maxPriceCents !== undefined) {
    return `de entre ${formatPriceArs(minPriceCents)} y ${formatPriceArs(maxPriceCents)}`;
  }
  if (maxPriceCents !== undefined) return `de menos de ${formatPriceArs(maxPriceCents)}`;
  if (minPriceCents !== undefined) return `de más de ${formatPriceArs(minPriceCents)}`;
  return undefined;
}

function momentPhrase(at: NonNullable<AssistantSearchCriteria['at']>): string {
  const day =
    at.day === 'today'
      ? 'hoy'
      : at.day === 'tomorrow'
        ? 'mañana'
        : `el ${(DAY_OF_WEEK_LABELS[at.day] ?? '').toLocaleLowerCase('es-AR')}`;
  return `abiertos ${day} a las ${at.time}`;
}

/**
 * El resumen de los criterios con los que buscó el asistente, para mostrar arriba de la lista:
 * "Busqué platos de menos de $ 10.000 abiertos ahora". Devuelve `undefined` si no hay criterios.
 */
export function formatCriteria(criteria: AssistantSearchCriteria | undefined): string | undefined {
  if (!criteria) return undefined;

  const typePlural = criteria.type ? TYPE_PLURALS[criteria.type] : undefined;
  const subject = criteria.kind === 'merchant' && typePlural ? typePlural : SUBJECTS[criteria.kind];
  const parts: string[] = [subject];

  if (criteria.kind !== 'merchant' && typePlural) parts.push(`en ${typePlural}`);
  const price = pricePhrase(criteria);
  if (price) parts.push(price);
  if (criteria.priceRanges) {
    parts.push(`de rango ${criteria.priceRanges.map(formatPriceRange).join(' o ')}`);
  }
  if (criteria.minScore !== undefined) {
    parts.push(`con puntaje de ${formatScore(criteria.minScore)} o más`);
  }
  if (criteria.services) {
    parts.push(
      `con ${joinList(criteria.services.map((s) => MERCHANT_SERVICE_LABELS[s].toLocaleLowerCase('es-AR')))}`,
    );
  }
  if (criteria.paymentMethods) {
    parts.push(
      `que aceptan ${joinList(criteria.paymentMethods.map((m) => MERCHANT_PAYMENT_METHOD_LABELS[m].toLocaleLowerCase('es-AR')))}`,
    );
  }
  if (criteria.at) parts.push(momentPhrase(criteria.at));
  else if (criteria.openNow) parts.push('abiertos ahora');
  if (criteria.near) parts.push('cerca tuyo');
  if (criteria.sort) parts.push(SORT_PHRASES[criteria.sort]);

  return `Busqué ${parts.join(' ')}`;
}

export type HighlightItem = { key: string; text: string; ariaLabel?: string };

/**
 * Los motivos de una tarjeta ("Por qué"), en el orden del servidor. Cada texto sale de un dato de
 * la propia tarjeta: si falta el dato, el motivo no se muestra aunque el servidor lo haya mandado.
 */
export function formatHighlights(card: AssistantRecommendationCard): HighlightItem[] {
  const items: HighlightItem[] = [];
  for (const highlight of card.highlights ?? []) {
    switch (highlight) {
      case 'price':
        if (card.menuItem) {
          items.push({ key: highlight, text: formatPriceArs(card.menuItem.priceCents) });
        }
        break;
      case 'score':
        if (card.averageScore !== undefined && card.averageScore !== null && !card.isNew) {
          const count = card.reviewCount ?? 0;
          items.push({
            key: highlight,
            text: `${formatScore(card.averageScore)} en ${count} ${count === 1 ? 'reseña' : 'reseñas'}`,
          });
        }
        break;
      case 'reviews':
        if (card.reviews.length > 0) {
          items.push({ key: highlight, text: 'Reseñas que lo respaldan' });
        }
        break;
      case 'open_now':
        if (card.openNow === true) items.push({ key: highlight, text: 'Abierto ahora' });
        break;
      case 'distance':
        if (card.distanceMeters !== undefined) {
          items.push({
            key: highlight,
            text: `A ${formatDistance(card.distanceMeters)}`,
            ariaLabel: formatDistanceAriaLabel(card.distanceMeters),
          });
        }
        break;
      case 'match':
        items.push({ key: highlight, text: 'Coincide con lo que pediste' });
        break;
    }
  }
  return items;
}
