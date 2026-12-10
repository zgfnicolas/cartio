import { nearbyMerchantsResponseSchema, type NearbyMerchantsRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { InvalidMerchantNearbyCursorError } from './merchants-nearby.rules.ts';
import type { MerchantNearbyService } from './merchants-nearby.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof InvalidMerchantNearbyCursorError) {
    throw new ApiError(400, 'invalid_cursor', 'El cursor de paginación es inválido');
  }
  throw error;
}

export function createMerchantNearbyController(service: MerchantNearbyService) {
  return {
    async search(input: NearbyMerchantsRequest, res: Response) {
      const page = await service.search(input).catch(toApiError);
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(nearbyMerchantsResponseSchema.parse(page));
    },
  };
}
