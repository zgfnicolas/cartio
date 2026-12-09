import type { ReviewReplyRequest, ReviewReplyResponse } from '@cartio/shared';
import {
  DuplicateReviewReplyError,
  type ReviewRepliesRepository,
  type ReviewReplyRecord,
  type ReviewReplyTransaction,
} from './reviews-replies.repository.ts';

export type ReviewReplyErrorCode =
  | 'unauthenticated'
  | 'review_not_found'
  | 'forbidden'
  | 'review_not_published'
  | 'review_reply_already_exists'
  | 'reply_not_found';

export class ReviewReplyError extends Error {
  readonly code: ReviewReplyErrorCode;

  constructor(code: ReviewReplyErrorCode) {
    super(code);
    this.code = code;
  }
}

export type ReviewRepliesServiceDeps = {
  repository: ReviewRepliesRepository;
  now?: () => Date;
};

function presentReply(reply: ReviewReplyRecord): ReviewReplyResponse {
  return {
    reviewId: reply.reviewId,
    body: reply.body,
    createdAt: reply.createdAt.toISOString(),
    editedAt: reply.editedAt ? reply.editedAt.toISOString() : null,
  };
}

async function requireOwnerOfReview(
  tx: ReviewReplyTransaction,
  userId: string,
  reviewId: string,
  options: { requirePublished: boolean },
): Promise<void> {
  // RN-22, RN-23, RN-27: el usuario tiene que seguir activo y verificado.
  if (!(await tx.hasActiveVerifiedUser(userId))) {
    throw new ReviewReplyError('unauthenticated');
  }

  const review = await tx.lockReviewTarget(reviewId);
  if (!review || review.deletedAt !== null) {
    throw new ReviewReplyError('review_not_found');
  }

  // RN-24: un comercio desactivado no revela ni permite operar sobre sus reseñas.
  if (!(await tx.lockActiveMerchant(review.merchantId))) {
    throw new ReviewReplyError('review_not_found');
  }

  // RN-20: valida contra la membresía vigente del comercio, no contra el autor histórico.
  const role = await tx.findMembershipRole(userId, review.merchantId);
  if (!role) throw new ReviewReplyError('review_not_found');
  // RN-18: solo el dueño responde; los empleados reciben 403.
  if (role !== 'owner') throw new ReviewReplyError('forbidden');

  // RN-18: solo se crean o editan respuestas sobre reseñas publicadas.
  if (options.requirePublished && review.status !== 'published') {
    throw new ReviewReplyError('review_not_published');
  }
}

export function createReviewRepliesService({
  repository,
  now = () => new Date(),
}: ReviewRepliesServiceDeps) {
  return {
    async createReply(
      userId: string,
      reviewId: string,
      input: ReviewReplyRequest,
    ): Promise<ReviewReplyResponse> {
      const created = await repository.transaction(async (tx) => {
        await requireOwnerOfReview(tx, userId, reviewId, { requirePublished: true });
        // RN-18: una única respuesta por reseña.
        if (await tx.findReply(reviewId)) {
          throw new ReviewReplyError('review_reply_already_exists');
        }
        try {
          return await tx.insertReply({
            reviewId,
            userId,
            body: input.body,
            createdAt: now(),
          });
        } catch (error) {
          if (error instanceof DuplicateReviewReplyError) {
            throw new ReviewReplyError('review_reply_already_exists');
          }
          throw error;
        }
      });

      return presentReply(created);
    },

    async updateReply(
      userId: string,
      reviewId: string,
      input: ReviewReplyRequest,
    ): Promise<ReviewReplyResponse> {
      const updated = await repository.transaction(async (tx) => {
        await requireOwnerOfReview(tx, userId, reviewId, { requirePublished: true });
        const reply = await tx.updateReply({
          reviewId,
          userId,
          body: input.body,
          editedAt: now(),
        });
        if (!reply) throw new ReviewReplyError('reply_not_found');
        return reply;
      });

      return presentReply(updated);
    },

    async deleteReply(userId: string, reviewId: string): Promise<void> {
      await repository.transaction(async (tx) => {
        // RN-18: sin plazo y también si la reseña fue ocultada, igual que el borrado de reseñas (#63).
        await requireOwnerOfReview(tx, userId, reviewId, { requirePublished: false });
        const deleted = await tx.deleteReply(reviewId);
        if (!deleted) throw new ReviewReplyError('reply_not_found');
      });
    },
  };
}

export type ReviewRepliesService = ReturnType<typeof createReviewRepliesService>;
