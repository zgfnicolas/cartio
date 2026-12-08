import { describe, expect, it } from 'vitest';
import {
  isReviewEditable,
  isWithinReviewWindow,
  menuItemScoreDeltas,
  REVIEW_EDIT_WINDOW_MS,
  REVIEW_WINDOW_MS,
} from './reviews.rules.ts';

describe('reglas puras de reseñas', () => {
  it('rn12 permite reseñar exactamente hasta las 7 × 24 h siguientes a la visita y rechaza después', () => {
    const visitCreatedAt = new Date('2026-12-01T15:00:00.000Z');
    const exactDeadline = new Date(visitCreatedAt.getTime() + REVIEW_WINDOW_MS);
    const oneMillisecondLate = new Date(exactDeadline.getTime() + 1);
    const beforeVisit = new Date(visitCreatedAt.getTime() - 1);

    expect(isWithinReviewWindow(visitCreatedAt, visitCreatedAt)).toBe(true);
    expect(isWithinReviewWindow(visitCreatedAt, exactDeadline)).toBe(true);
    expect(isWithinReviewWindow(visitCreatedAt, oneMillisecondLate)).toBe(false);
    expect(isWithinReviewWindow(visitCreatedAt, beforeVisit)).toBe(false);
  });

  it('rn13 la reseña se edita hasta las 48 h exactas si está publicada y no borrada', () => {
    const createdAt = new Date('2026-12-01T15:00:00.000Z');
    const review = { status: 'published' as const, deletedAt: null, createdAt };
    const deadline = new Date(createdAt.getTime() + REVIEW_EDIT_WINDOW_MS);

    expect(isReviewEditable(review, createdAt)).toBe(true);
    expect(isReviewEditable(review, deadline)).toBe(true);
    expect(isReviewEditable(review, new Date(deadline.getTime() + 1))).toBe(false);
    expect(isReviewEditable(review, new Date(createdAt.getTime() - 1))).toBe(false);
    expect(isReviewEditable({ ...review, status: 'hidden' }, createdAt)).toBe(false);
    expect(isReviewEditable({ ...review, deletedAt: createdAt }, createdAt)).toBe(false);
  });

  it('rn14 al reemplazar productos calcula cuánto entra, sale y cambia en cada uno', () => {
    const a = '11111111-1111-4111-8111-111111111111';
    const b = '22222222-2222-4222-8222-222222222222';
    const c = '33333333-3333-4333-8333-333333333333';
    const d = '44444444-4444-4444-8444-444444444444';
    expect(
      menuItemScoreDeltas(
        [
          { menuItemId: b, score: 4 },
          { menuItemId: a, score: 5 },
          { menuItemId: d, score: 3 },
          { menuItemId: null, score: 2 },
        ],
        [
          { menuItemId: a, score: 2 },
          { menuItemId: c, score: 5 },
          { menuItemId: d, score: 3 },
          { menuItemId: null, score: 5 },
        ],
      ),
    ).toEqual([
      { menuItemId: a, scoreDelta: -3, countDelta: 0 },
      { menuItemId: b, scoreDelta: -4, countDelta: -1 },
      { menuItemId: c, scoreDelta: 5, countDelta: 1 },
    ]);
  });

  it('rn14 borrar es pasar a ninguna lista y publicar es partir de ninguna', () => {
    const a = '11111111-1111-4111-8111-111111111111';
    expect(menuItemScoreDeltas([{ menuItemId: a, score: 4 }], [])).toEqual([
      { menuItemId: a, scoreDelta: -4, countDelta: -1 },
    ]);
    expect(menuItemScoreDeltas([], [{ menuItemId: a, score: 4 }])).toEqual([
      { menuItemId: a, scoreDelta: 4, countDelta: 1 },
    ]);
  });
});
