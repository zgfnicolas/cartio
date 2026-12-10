import { publicReviewSchema } from '@cartio/shared';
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
  it('rn40 formatea fechas en huso horario de Argentina', () => {
    // 2026-12-10T01:30:00Z corresponde al 9 de diciembre de 2026 en Argentina (UTC-3).
    const formatted = formatReviewDate('2026-12-10T01:30:00.000Z');
    expect(formatted).toContain('9');
    expect(formatted).toContain('2026');
  });

  it('extrae solo los sub-puntajes presentes', () => {
    expect(extractReviewAspectScores(baseReview)).toEqual([
      { key: 'food', label: 'Comida', value: 5 },
      { key: 'service', label: 'Atención', value: 4 },
      { key: 'valueForMoney', label: 'Precio-calidad', value: 5 },
    ]);
  });

  it('mapea todas las etiquetas cerradas según docs/data_model.md', () => {
    expect(REVIEW_TAG_LABELS.friendly_staff).toBe('Buena atención');
    expect(REVIEW_TAG_LABELS.work_friendly).toBe('Apto para trabajar');
    expect(MEAL_TIME_LABELS.afternoon_snack).toBe('Merienda');
    expect(SERVICE_MODE_LABELS.dine_in).toBe('En el local');
    expect(OCCASION_LABELS.couple).toBe('En pareja');
    expect(WAIT_TIME_LABELS.from_10_to_20).toBe('10 a 20 min');
  });
});
