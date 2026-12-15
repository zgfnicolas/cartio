import {
  acceptReviewFlagResponseSchema,
  adminModerationQuerySchema,
  adminModerationResponseSchema,
  adminReviewFlagListQuerySchema,
  adminReviewFlagListResponseSchema,
  hideReviewRequestSchema,
  rejectReviewFlagResponseSchema,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  ReviewModerationError,
  type ReviewModerationErrorCode,
  type ReviewModerationService,
} from './reviews-moderation.service.ts';

function unauthenticated(): ApiError {
  return new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
}

function toProblem(code: ReviewModerationErrorCode): ApiError {
  switch (code) {
    case 'flag_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta denuncia');
    case 'flag_already_resolved':
      return new ApiError(409, 'flag_already_resolved', 'Esta denuncia ya fue resuelta');
    case 'review_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta reseña');
    case 'review_already_hidden':
      return new ApiError(409, 'review_already_hidden', 'La reseña ya está oculta');
    case 'review_not_hidden':
      return new ApiError(409, 'review_not_hidden', 'La reseña no está oculta');
    case 'review_not_restorable':
      return new ApiError(
        409,
        'review_not_restorable',
        'No se puede restaurar la reseña de una visita anulada',
      );
    case 'invalid_cursor':
      return new ApiError(400, 'invalid_cursor', 'El cursor no es válido');
    default: {
      const exhaustive: never = code;
      throw new Error(`Código de error de moderación inesperado: ${String(exhaustive)}`);
    }
  }
}

function toApiError(error: unknown): never {
  if (!(error instanceof ReviewModerationError)) throw error;
  throw toProblem(error.code);
}

export function createReviewModerationController(service: ReviewModerationService) {
  return {
    async listModerationReviews(query: unknown, res: Response) {
      const input = adminModerationQuerySchema.parse(query);
      const page = await service.listModerationReviews(input).catch(toApiError);
      res.status(200).json(adminModerationResponseSchema.parse(page));
    },
    async list(query: unknown, res: Response) {
      const parsed = adminReviewFlagListQuerySchema.parse(query);
      const page = await service.listOpenFlags(parsed).catch(toApiError);
      res.status(200).json(adminReviewFlagListResponseSchema.parse(page));
    },

    async accept(userId: string | undefined, flagId: string, res: Response) {
      if (!userId) throw unauthenticated();
      const result = await service.acceptFlag(userId, flagId).catch(toApiError);
      res.status(200).json(acceptReviewFlagResponseSchema.parse(result));
    },

    async reject(userId: string | undefined, flagId: string, res: Response) {
      if (!userId) throw unauthenticated();
      const result = await service.rejectFlag(userId, flagId).catch(toApiError);
      res.status(200).json(rejectReviewFlagResponseSchema.parse(result));
    },

    async hide(userId: string | undefined, reviewId: string, body: unknown, res: Response) {
      if (!userId) throw unauthenticated();
      const input = hideReviewRequestSchema.parse(body ?? {});
      await service.hideReview(userId, reviewId, input.reason).catch(toApiError);
      res.status(204).end();
    },

    async restore(userId: string | undefined, reviewId: string, res: Response) {
      if (!userId) throw unauthenticated();
      await service.restoreReview(userId, reviewId).catch(toApiError);
      res.status(204).end();
    },
  };
}
