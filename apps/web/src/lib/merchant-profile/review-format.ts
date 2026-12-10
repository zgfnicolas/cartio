import type {
  MealTime,
  Occasion,
  PublicReview,
  ReviewTag,
  ServiceMode,
  WaitTime,
} from '@cartio/shared';

// Etiquetas cerradas de reseñas alineadas con docs/data_model.md.
export const REVIEW_TAG_LABELS = {
  friendly_staff: 'Buena atención',
  fast: 'Rápido',
  generous_portions: 'Porciones abundantes',
  good_value: 'Buen precio',
  nice_ambience: 'Lindo ambiente',
  family_friendly: 'Ideal para ir en familia',
  work_friendly: 'Apto para trabajar',
} as const satisfies Record<ReviewTag, string>;

export const MEAL_TIME_LABELS = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  afternoon_snack: 'Merienda',
  dinner: 'Cena',
  late_night: 'Trasnoche',
} as const satisfies Record<MealTime, string>;

export const SERVICE_MODE_LABELS = {
  dine_in: 'En el comercio',
  takeaway: 'Para llevar',
  delivery: 'Delivery',
} as const satisfies Record<ServiceMode, string>;

export const OCCASION_LABELS = {
  solo: 'Solo',
  couple: 'En pareja',
  family: 'En familia',
  friends: 'Con amigos',
  work: 'Trabajo',
} as const satisfies Record<Occasion, string>;

export const WAIT_TIME_LABELS = {
  under_10: 'Menos de 10 min',
  from_10_to_20: '10 a 20 min',
  from_20_to_40: '20 a 40 min',
  over_40: 'Más de 40 min',
} as const satisfies Record<WaitTime, string>;

export type ReviewAspectScore = {
  key: 'food' | 'service' | 'ambience' | 'cleanliness' | 'valueForMoney';
  label: string;
  value: number;
};

const REVIEW_ASPECT_DEFINITIONS: readonly {
  key: ReviewAspectScore['key'];
  label: string;
}[] = [
  { key: 'food', label: 'Comida' },
  { key: 'service', label: 'Atención' },
  { key: 'ambience', label: 'Ambiente' },
  { key: 'cleanliness', label: 'Limpieza' },
  { key: 'valueForMoney', label: 'Precio-calidad' },
];

export function extractReviewAspectScores(review: PublicReview): ReviewAspectScore[] {
  const scores: ReviewAspectScore[] = [];
  for (const aspect of REVIEW_ASPECT_DEFINITIONS) {
    const value = review[aspect.key];
    if (value !== null) {
      scores.push({ key: aspect.key, label: aspect.label, value });
    }
  }
  return scores;
}

const argentinaDateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  // RN-40: las fechas visibles al usuario se muestran en hora de Argentina.
  timeZone: 'America/Argentina/Buenos_Aires',
});

export function formatReviewDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return argentinaDateFormatter.format(date);
}
