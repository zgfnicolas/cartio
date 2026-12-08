import { describe, expect, it, vi } from 'vitest';
import type { VisitReviewFlagRepository } from './reviews-visit-flag.repository.ts';
import { createVisitReviewFlagService } from './reviews-visit-flag.service.ts';

describe('denuncia automática por una visita anulada', () => {
  it('rn25 solo deriva a moderación cuando la visita ya tiene una reseña', async () => {
    const repository = {
      findReview: vi
        .fn<VisitReviewFlagRepository['findReview']>()
        .mockResolvedValueOnce(undefined)
        .mockResolvedValueOnce({ id: 'review' }),
      flagReview: vi.fn<VisitReviewFlagRepository['flagReview']>().mockResolvedValue(undefined),
    };
    const service = createVisitReviewFlagService(repository);
    const now = new Date('2026-12-05T12:00:00.000Z');
    await service.flagVoidedVisitReview('without-review', 'owner', 'Motivo de prueba', now);
    expect(repository.flagReview).not.toHaveBeenCalled();
    await service.flagVoidedVisitReview('with-review', 'owner', 'Motivo de prueba', now);
    expect(repository.flagReview).toHaveBeenCalledExactlyOnceWith(
      'review',
      'owner',
      'Motivo de prueba',
      now,
    );
  });
});
