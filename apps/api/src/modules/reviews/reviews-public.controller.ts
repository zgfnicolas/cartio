import { publicReviewListResponseSchema, type PublicReviewListQuery } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  InvalidReviewListCursorError,
  PublicReviewsMerchantNotFoundError,
  type PublicReviewsService,
} from './reviews-public.service.ts';

const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof PublicReviewsMerchantNotFoundError) throw merchantNotFound();
  if (error instanceof InvalidReviewListCursorError) {
    throw new ApiError(400, 'invalid_cursor', 'El cursor de paginación es inválido');
  }
  throw error;
}

export function createPublicReviewsController(service: PublicReviewsService) {
  return {
    async listByMerchant(
      slug: string | undefined,
      query: PublicReviewListQuery,
      res: Response,
      publicMaxAgeSeconds?: number,
    ) {
      if (!slug) throw merchantNotFound();
      const page = await service.listByMerchantSlug(slug, query).catch(toApiError);
      // Valida antes de abrir la caché pública para que un error de esquema nunca salga cacheado.
      const body = publicReviewListResponseSchema.parse(page);
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(body);
    },
  };
}
