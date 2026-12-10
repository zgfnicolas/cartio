import {
  mealTimeSchema,
  occasionSchema,
  publicReviewSchema,
  reviewTagSchema,
  serviceModeSchema,
  waitTimeSchema,
} from '@cartio/shared';
import { describe, expect, it } from 'vitest';

import {
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  REVIEW_TAG_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
  extractReviewAspectScores,
  formatReviewDate,
} from './review-format';

const baseReview = publicReviewSchema.parse({
  id: '00000000-0000-4000-8000-000000000101',
  merchantId: '00000000-0000-4000-8000-000000000001',
  authorName: 'Lucía',
  overall: 5,
  food: 5,
  service: 4,
  ambience: null,
  cleanliness: null,
  valueForMoney: 5,
  mealTime: 'lunch',
  serviceMode: 'dine_in',
  occasion: 'friends',
  spendPerPersonCents: 1200000,
  waitTime: 'under_10',
  tags: ['friendly_staff', 'good_value'],
  title: 'Excelente atención',
  body: 'Fui al mediodía con amigos y el café estaba buenísimo, todo salió rápido y muy fresco.',
  wouldReturn: true,
  items: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      menuItemId: '00000000-0000-4000-8000-000000000020',
      name: 'Flat White',
      score: 5,
      tags: ['cremoso'],
      comment: 'Bien balanceado',
      recommends: true,
    },
  ],
  photos: [],
  reply: null,
  createdAt: '2026-12-10T01:30:00.000Z',
  editedAt: null,
});

describe('formateadores de reseñas', () => {
  it('rn40 formatea fechas en el borde exacto de la medianoche de Argentina y conserva fechas inválidas', () => {
    // 02:59:59.999Z sigue siendo 9 dic 2026 en UTC-3; 03:00:00.000Z ya es 10 dic 2026.
    const beforeMidnight = formatReviewDate('2026-12-10T02:59:59.999Z');
    const afterMidnight = formatReviewDate('2026-12-10T03:00:00.000Z');

    expect(beforeMidnight).toMatch(/\b9\b.*dic.*2026/i);
    expect(afterMidnight).toMatch(/\b10\b.*dic.*2026/i);
    expect(formatReviewDate('fecha-invalida')).toBe('fecha-invalida');
  });

  it('extrae solo los sub-puntajes presentes', () => {
    expect(extractReviewAspectScores(baseReview)).toEqual([
      { key: 'food', label: 'Comida', value: 5 },
      { key: 'service', label: 'Atención', value: 4 },
      { key: 'valueForMoney', label: 'Precio-calidad', value: 5 },
    ]);
  });

  it('mapea todas las etiquetas cerradas según docs/data_model.md', () => {
    expect(Object.keys(REVIEW_TAG_LABELS).toSorted()).toEqual(reviewTagSchema.options.toSorted());
    expect(Object.keys(MEAL_TIME_LABELS).toSorted()).toEqual(mealTimeSchema.options.toSorted());
    expect(Object.keys(SERVICE_MODE_LABELS).toSorted()).toEqual(
      serviceModeSchema.options.toSorted(),
    );
    expect(Object.keys(OCCASION_LABELS).toSorted()).toEqual(occasionSchema.options.toSorted());
    expect(Object.keys(WAIT_TIME_LABELS).toSorted()).toEqual(waitTimeSchema.options.toSorted());

    expect(REVIEW_TAG_LABELS.friendly_staff).toBe('Buena atención');
    expect(REVIEW_TAG_LABELS.work_friendly).toBe('Apto para trabajar');
    expect(SERVICE_MODE_LABELS.dine_in).toBe('En el comercio');
  });
});
