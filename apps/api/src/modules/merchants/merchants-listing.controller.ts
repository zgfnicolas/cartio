import { merchantListResponseSchema, type MerchantListQuery } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { InvalidMerchantListCursorError } from './merchants-listing.rules.ts';
import type { MerchantListingService } from './merchants-listing.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof InvalidMerchantListCursorError) {
    throw new ApiError(400, 'invalid_cursor', 'El cursor de paginación es inválido');
  }
  throw error;
}

export function createMerchantListingController(service: MerchantListingService) {
  return {
    async list(query: MerchantListQuery, res: Response, publicMaxAgeSeconds?: number) {
      const page = await service.list(query).catch(toApiError);
      if (publicMaxAgeSeconds !== undefined) {
        res.setHeader('Cache-Control', `public, max-age=${publicMaxAgeSeconds}`);
      }
      res.status(200).json(merchantListResponseSchema.parse(page));
    },
  };
}
