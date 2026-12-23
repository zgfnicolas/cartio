import type {
  AssistantRecommendationCard,
  AssistantRelaxedConstraint,
  AssistantSearchCriteria,
} from '@cartio/shared';

import { MENU_ITEM_TAG_LABELS, formatPriceRange } from '@/lib/merchant-labels';
import {
  DAY_OF_WEEK_LABELS,
  MERCHANT_PAYMENT_METHOD_LABELS,
  MERCHANT_SERVICE_LABELS,
  formatPriceArs,
  formatScore,
} from '@/lib/merchant-profile/format';
import {
  MEAL_TIME_LABELS,
  REVIEW_TAG_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
} from '@/lib/merchant-profile/review-format';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';

// El servidor manda códigos y filtros verificados, nunca frases (RN-30). Acá se arma el texto con
// los mismos formateadores que usa el resto de la web.

const SUBJECTS = {
  dish: 'platos',
  merchant: 'comercios',
  reviews: 'reseñas',
  merchant_info: 'un comercio',
  reward: 'recompensas',
  compare: 'comercios para comparar',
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
  popularity: 'ordenados por popularidad',
  novelty: 'priorizando los nuevos',
  wait_time: 'ordenados por menor espera',
} as const satisfies Record<NonNullable<AssistantSearchCriteria['sort']>, string>;

const OCCASION_CRITERIA_PHRASES = {
  solo: 'para ir solo',
  couple: 'para ir en pareja',
  family: 'para ir en familia',
  friends: 'para ir con amigos',
  work: 'para trabajar',
} as const satisfies Record<NonNullable<AssistantSearchCriteria['occasion']>, string>;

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
  if (criteria.dietaryTags && criteria.dietaryTags.length > 0) {
    parts.push(
      `con opciones ${joinList(
        criteria.dietaryTags.map((tag) =>
          tag === 'gluten_free' ? 'sin TACC' : MENU_ITEM_TAG_LABELS[tag].toLocaleLowerCase('es-AR'),
        ),
      )}`,
    );
  }
  const price = pricePhrase(criteria);
  if (price) parts.push(price);
  if (criteria.maxSpendPerPersonCents !== undefined) {
    parts.push(`de hasta ${formatPriceArs(criteria.maxSpendPerPersonCents)} por persona`);
  }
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
  if (criteria.excludeDietaryTags && criteria.excludeDietaryTags.length > 0) {
    parts.push(
      `sin ${joinList(criteria.excludeDietaryTags.map((tag) => MENU_ITEM_TAG_LABELS[tag].toLocaleLowerCase('es-AR')))}`,
    );
  }
  if (criteria.excludeTypes && criteria.excludeTypes.length > 0) {
    parts.push(`que no sean ${joinList(criteria.excludeTypes.map((type) => TYPE_PLURALS[type]))}`);
  }
  if (criteria.place) parts.push(`en ${criteria.place.name}`);
  if (criteria.hasReward) parts.push('con recompensas activas');
  if (criteria.isNew) parts.push('nuevos en Cartio');
  if (criteria.occasion) parts.push(OCCASION_CRITERIA_PHRASES[criteria.occasion]);
  if (criteria.mealTime) {
    parts.push(`para ${MEAL_TIME_LABELS[criteria.mealTime].toLocaleLowerCase('es-AR')}`);
  }
  if (criteria.serviceMode) {
    parts.push(
      `con modalidad ${SERVICE_MODE_LABELS[criteria.serviceMode].toLocaleLowerCase('es-AR')}`,
    );
  }
  if (criteria.maxWaitTime) {
    parts.push(
      `con espera de ${WAIT_TIME_LABELS[criteria.maxWaitTime].toLocaleLowerCase('es-AR')}`,
    );
  }
  if (criteria.at) parts.push(momentPhrase(criteria.at));
  else if (criteria.openNow) parts.push('abiertos ahora');
  if (criteria.near) parts.push('cerca tuyo');
  if (criteria.sort) parts.push(SORT_PHRASES[criteria.sort]);

  return `Busqué ${parts.join(' ')}`;
}

// Lo que el servidor sacó para encontrar algo (#333): una lista cerrada de códigos, con el texto acá.
const RELAXED_LABELS = {
  open_now: 'abierto ahora',
  price: 'el precio pedido',
  distance: 'la cercanía',
  place: 'la zona',
  score: 'el puntaje mínimo',
  services: 'los servicios',
  payment_methods: 'el medio de pago',
  type: 'el tipo de comercio',
  category: 'la categoría',
  wait_time: 'la espera máxima',
  aspect_score: 'el puntaje por aspecto',
  occasion: 'la ocasión',
  meal_time: 'el momento de la comida',
  service_mode: 'la modalidad',
  reward: 'las recompensas',
  new: 'que sea nuevo',
} as const satisfies Record<AssistantRelaxedConstraint, string>;

/**
 * Qué no se cumple en una respuesta relajada: "No se cumple: abierto ahora y el precio pedido".
 * Devuelve `undefined` si no se relajó nada.
 */
export function formatRelaxed(
  relaxed: readonly AssistantRelaxedConstraint[] | undefined,
): string | undefined {
  if (!relaxed || relaxed.length === 0) return undefined;
  return `No se cumple: ${joinList(relaxed.map((code) => RELAXED_LABELS[code]))}.`;
}

/** "Abre hoy a las 20:00": la próxima apertura de un comercio cerrado, calculada por el servidor (RN-40). */
export function formatOpensAt(card: AssistantRecommendationCard): string | undefined {
  const opensAt = card.signals?.opensAt;
  if (!opensAt || card.openNow === true) return undefined;
  return `Abre ${opensAt.day === 'today' ? 'hoy' : 'mañana'} a las ${opensAt.time}`;
}

export function formatStampProgress(progress: {
  balance: number;
  rewardName: string;
  stampsNeeded: number;
  expiringSoon: number;
}): string {
  const stamps = `${progress.balance} ${progress.balance === 1 ? 'sello' : 'sellos'}`;
  const status =
    progress.stampsNeeded === 0
      ? `ya podés canjear ${progress.rewardName}`
      : `te ${progress.stampsNeeded === 1 ? 'falta 1 sello' : `faltan ${progress.stampsNeeded} sellos`} para ${progress.rewardName}`;
  const expiring = progress.expiringSoon > 0 ? ` · ${progress.expiringSoon} por vencer` : '';
  return `Tenés ${stamps}: ${status}${expiring}`;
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
      case 'dietary': {
        // RN-30: si la tarjeta cita un plato puntual, valida solo contra sus propias etiquetas.
        const tags =
          card.menuItem !== undefined
            ? (card.menuItem.tags ?? [])
            : (card.signals?.dietaryTags ?? []);
        if (tags.length > 0) {
          items.push({
            key: highlight,
            text: tags.map((tag) => MENU_ITEM_TAG_LABELS[tag]).join(' · '),
          });
        }
        break;
      }
      case 'ambience':
        if (card.signals?.ambienceScore !== undefined && card.signals.ambienceScore >= 4) {
          items.push({
            key: highlight,
            text: `Ambiente ${formatScore(card.signals.ambienceScore)}`,
          });
        }
        break;
      case 'service':
        if (card.signals?.serviceScore !== undefined && card.signals.serviceScore >= 4) {
          items.push({
            key: highlight,
            text: `Atención ${formatScore(card.signals.serviceScore)}`,
          });
        }
        break;
      case 'speed':
        if (
          card.signals?.typicalWaitTime === 'under_10' ||
          card.signals?.typicalWaitTime === 'from_10_to_20'
        ) {
          items.push({
            key: highlight,
            text: `Espera: ${WAIT_TIME_LABELS[card.signals.typicalWaitTime]}`,
          });
        }
        break;
      case 'value':
        if (card.signals?.valueScore !== undefined && card.signals.valueScore >= 4) {
          items.push({
            key: highlight,
            text: `Precio-calidad ${formatScore(card.signals.valueScore)}`,
          });
        }
        break;
      case 'portions':
        if (card.signals?.verifiedTags?.includes('generous_portions')) {
          items.push({ key: highlight, text: REVIEW_TAG_LABELS.generous_portions });
        }
        break;
      case 'family':
        if (card.signals?.verifiedTags?.includes('family_friendly')) {
          items.push({ key: highlight, text: REVIEW_TAG_LABELS.family_friendly });
        }
        break;
      case 'work':
        if (card.signals?.verifiedTags?.includes('work_friendly')) {
          items.push({ key: highlight, text: REVIEW_TAG_LABELS.work_friendly });
        }
        break;
      case 'reward':
        if (card.signals?.stampProgress) {
          // #334: el avance del propio cartón; los números y el nombre salen del servidor (RN-30).
          items.push({ key: highlight, text: formatStampProgress(card.signals.stampProgress) });
        } else if (card.signals?.featuredReward) {
          const { name, stampCost } = card.signals.featuredReward;
          items.push({
            key: highlight,
            text: `Recompensa: ${name} (${stampCost} ${stampCost === 1 ? 'sello' : 'sellos'})`,
          });
        }
        break;
      case 'popular':
        if ((card.signals?.recentReviews90d ?? 0) >= 5) {
          items.push({ key: highlight, text: 'Muy elegido recientemente' });
        }
        break;
      case 'new':
        if (card.isNew === true) {
          items.push({ key: highlight, text: 'Nuevo en Cartio' });
        }
        break;
    }
  }
  return items;
}
