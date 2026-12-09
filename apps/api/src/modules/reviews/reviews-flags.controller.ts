import { createReviewFlagRequestSchema, reviewFlagResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  ReviewFlagError,
  type ReviewFlagErrorCode,
  type ReviewFlagsService,
} from './reviews-flags.service.ts';

function unauthenticated(): ApiError {
  return new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
}

function toApiError(error: unknown): never {
  if (!(error instanceof ReviewFlagError)) throw error;
  throw toProblem(error.code);
}

function toProblem(code: ReviewFlagErrorCode): ApiError {
  switch (code) {
    case 'unauthenticated':
      return unauthenticated();
    case 'review_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta reseña');
    case 'flag_already_exists':
      return new ApiError(409, 'flag_already_exists', 'Ya denunciaste esta reseña');
    case 'rate_limited':
      return new ApiError(
        429,
        'rate_limited',
        'Llegaste al límite de 10 denuncias por día, probá más tarde',
      );
    default: {
      const exhaustive: never = code;
      throw new Error(`Código de error de denuncia inesperado: ${String(exhaustive)}`);
    }
  }
}

export function createReviewFlagsController(service: ReviewFlagsService) {
  return {
    async create(userId: string | undefined, reviewId: string, body: unknown, res: Response) {
      if (!userId) throw unauthenticated();
      const input = createReviewFlagRequestSchema.parse(body);
      const flag = await service.flagReview(userId, reviewId, input).catch(toApiError);
      res.status(201).json(reviewFlagResponseSchema.parse(flag));
    },
  };
}
