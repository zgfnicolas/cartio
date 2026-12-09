import { reviewReplyResponseSchema, type ReviewReplyRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  ReviewReplyError,
  type ReviewRepliesService,
  type ReviewReplyErrorCode,
} from './reviews-replies.service.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function mapReviewReplyError(code: ReviewReplyErrorCode): ApiError {
  switch (code) {
    case 'unauthenticated':
      return unauthenticated();
    case 'review_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta reseña');
    case 'reply_not_found':
      return new ApiError(404, 'not_found', 'Esta reseña todavía no tiene una respuesta');
    case 'forbidden':
      return new ApiError(403, 'forbidden', 'Solo el dueño del comercio puede responder reseñas');
    case 'review_not_published':
      return new ApiError(
        409,
        'review_not_published',
        'Solo podés responder o editar respuestas en reseñas publicadas',
      );
    case 'review_reply_already_exists':
      return new ApiError(409, 'review_reply_already_exists', 'Esta reseña ya tiene una respuesta');
    default: {
      const exhaustive: never = code;
      throw new Error(`Código de error de respuesta inesperado: ${String(exhaustive)}`);
    }
  }
}

function toApiError(error: unknown): never {
  if (error instanceof ReviewReplyError) throw mapReviewReplyError(error.code);
  throw error;
}

function requireUserId(userId: string | undefined): string {
  if (!userId) throw unauthenticated();
  return userId;
}

export function createReviewRepliesController(service: ReviewRepliesService) {
  return {
    async create(
      userId: string | undefined,
      reviewId: string,
      input: ReviewReplyRequest,
      res: Response,
    ) {
      const created = await service
        .createReply(requireUserId(userId), reviewId, input)
        .catch(toApiError);
      res.status(201).json(reviewReplyResponseSchema.parse(created));
    },

    async update(
      userId: string | undefined,
      reviewId: string,
      input: ReviewReplyRequest,
      res: Response,
    ) {
      const updated = await service
        .updateReply(requireUserId(userId), reviewId, input)
        .catch(toApiError);
      res.status(200).json(reviewReplyResponseSchema.parse(updated));
    },

    async remove(userId: string | undefined, reviewId: string, res: Response) {
      await service.deleteReply(requireUserId(userId), reviewId).catch(toApiError);
      res.status(204).end();
    },
  };
}
