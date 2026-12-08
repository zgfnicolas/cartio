import { describe, expect, it } from 'vitest';
import {
  isReviewEditable,
  isWithinReviewWindow,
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
});
