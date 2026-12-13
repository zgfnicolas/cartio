import {
  ownReviewListResponseSchema,
  ownReviewResponseSchema,
  reviewResponseSchema,
  type CreateReviewRequest,
  type UpdateReviewRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { ReviewError, type ReviewErrorCode, type ReviewsService } from './reviews.service.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function mapReviewError(code: ReviewErrorCode): ApiError {
  switch (code) {
    case 'unauthenticated':
      return unauthenticated();
    case 'forbidden_own_merchant':
      return new ApiError(403, 'forbidden', 'No podés reseñar tu propio comercio');
    case 'visit_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta visita');
    case 'merchant_inactive':
      return new ApiError(
        409,
        'merchant_inactive',
        'Este comercio está desactivado y no recibe reseñas',
      );
    case 'visit_voided':
      return new ApiError(409, 'visit_voided', 'No podés reseñar una visita anulada');
    case 'review_window_expired':
      return new ApiError(409, 'review_window_expired', 'Pasaron más de 7 días desde tu visita');
    case 'review_already_exists':
      return new ApiError(409, 'review_already_exists', 'Esta visita ya tiene una reseña');
    case 'invalid_menu_item':
      return new ApiError(
        400,
        'invalid_menu_item',
        'Alguno de los productos elegidos no corresponde a este comercio',
      );
    case 'review_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta reseña');
    case 'review_not_editable':
      return new ApiError(
        409,
        'review_not_editable',
        'Solo podés editar tu reseña durante las 48 h siguientes a publicarla, si no está oculta',
      );
    case 'invalid_review_cursor':
      return new ApiError(400, 'invalid_cursor', 'El cursor de reseñas no es válido');
    default: {
      const exhaustive: never = code;
      throw new Error(`Código de error de reseña inesperado: ${String(exhaustive)}`);
    }
  }
}

function toApiError(error: unknown): never {
  if (error instanceof ReviewError) throw mapReviewError(error.code);
  throw error;
}

export function createReviewsController(service: ReviewsService, basePath: string) {
  return {
    async create(userId: string | undefined, input: CreateReviewRequest, res: Response) {
      if (!userId) throw unauthenticated();
      const created = await service.createReview(userId, input).catch(toApiError);
      const parsed = reviewResponseSchema.parse(created);
      res.status(201).location(`${basePath}/${parsed.id}`).json(parsed);
    },

    async get(userId: string | undefined, reviewId: string, res: Response) {
      if (!userId) throw unauthenticated();
      const review = await service.getOwnReview(userId, reviewId).catch(toApiError);
      res.status(200).json(ownReviewResponseSchema.parse(review));
    },

    async getVisitContext(userId: string | undefined, visitId: string, res: Response) {
      if (!userId) throw unauthenticated();
      const context = await service.getVisitContext(userId, visitId).catch(toApiError);
      res.status(200).json(context);
    },

    async listOwn(
      userId: string | undefined,
      query: Parameters<ReviewsService['listOwnReviews']>[1],
      res: Response,
    ) {
      if (!userId) throw unauthenticated();
      const result = await service.listOwnReviews(userId, query).catch(toApiError);
      res.status(200).json(ownReviewListResponseSchema.parse(result));
    },

    async update(
      userId: string | undefined,
      reviewId: string,
      input: UpdateReviewRequest,
      res: Response,
    ) {
      if (!userId) throw unauthenticated();
      const updated = await service.updateReview(userId, reviewId, input).catch(toApiError);
      res.status(200).json(reviewResponseSchema.parse(updated));
    },

    async remove(userId: string | undefined, reviewId: string, res: Response) {
      if (!userId) throw unauthenticated();
      await service.deleteReview(userId, reviewId).catch(toApiError);
      res.status(204).end();
    },
  };
}
