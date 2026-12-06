import { reviewResponseSchema, type CreateReviewRequest } from '@cartio/shared';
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
  };
}
