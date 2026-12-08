import type { VisitReviewFlagRepository } from './reviews-visit-flag.repository.ts';

export function createVisitReviewFlagService(repository: VisitReviewFlagRepository) {
  return {
    async flagVoidedVisitReview(visitId: string, ownerId: string, reason: string, at: Date) {
      const review = await repository.findReview(visitId);
      if (review) await repository.flagReview(review.id, ownerId, reason, at);
    },
  };
}

export type VisitReviewFlagService = ReturnType<typeof createVisitReviewFlagService>;
