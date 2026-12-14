import type { CreateReviewFlagRequest } from '@cartio/shared';
import {
  DuplicateReviewFlagError,
  type ReviewFlagsRepository,
} from './reviews-flags.repository.ts';

export type ReviewFlagErrorCode =
  'unauthenticated' | 'review_not_found' | 'flag_already_exists' | 'rate_limited';

export class ReviewFlagError extends Error {
  readonly code: ReviewFlagErrorCode;

  constructor(code: ReviewFlagErrorCode) {
    super(code);
    this.name = 'ReviewFlagError';
    this.code = code;
  }
}

// RN-16: una denuncia por persona y reseña, hasta 10 por día, solo sobre reseñas publicadas.
export const REVIEW_FLAG_DAILY_LIMIT = 10;
const DAY_MS = 24 * 60 * 60_000;

export function createReviewFlagsService(deps: {
  repository: ReviewFlagsRepository;
  now?: () => Date;
}) {
  const now = deps.now ?? (() => new Date());
  return {
    async flagReview(userId: string, reviewId: string, input: CreateReviewFlagRequest) {
      const createdAt = now();
      const since = new Date(createdAt.getTime() - DAY_MS);
      const flag = await deps.repository.transaction(async (tx) => {
        if (!(await tx.hasActiveVerifiedCustomer(userId))) {
          throw new ReviewFlagError('unauthenticated');
        }
        const review = await tx.lockPublishedReview(reviewId);
        if (!review) throw new ReviewFlagError('review_not_found');
        if ((await tx.countRecentFlagsByUser(userId, since)) >= REVIEW_FLAG_DAILY_LIMIT) {
          throw new ReviewFlagError('rate_limited');
        }
        try {
          return await tx.insertFlag({
            reviewId: review.id,
            userId,
            reason: input.reason,
            createdAt,
          });
        } catch (error) {
          // La UNIQUE (review_id, user_id) es la última barrera ante denuncias simultáneas (RN-16).
          if (error instanceof DuplicateReviewFlagError) {
            throw new ReviewFlagError('flag_already_exists');
          }
          throw error;
        }
      });
      return { ...flag, createdAt: flag.createdAt.toISOString() };
    },
  };
}

export type ReviewFlagsService = ReturnType<typeof createReviewFlagsService>;
