import { describe, expect, it } from 'vitest';
import { isWithinReviewWindow, REVIEW_WINDOW_MS } from './reviews.rules.ts';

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
});
