import { merchantProfileResponseSchema, type UpdateMerchantProfileRequest } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { MerchantProfileNotFoundError, type MerchantService } from './merchants.service.ts';

const notFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof MerchantProfileNotFoundError) throw notFound();
  throw error;
}

export function createMerchantController(service: MerchantService) {
  return {
    async getPublicProfile(slug: string | undefined, res: Response) {
      if (!slug) throw notFound();
      const profile = await service.getPublicProfile(slug).catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },

    async updateProfile(
      userId: string | undefined,
      merchantId: string | undefined,
      patch: UpdateMerchantProfileRequest,
      res: Response,
    ) {
      if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      if (!merchantId) throw notFound();
      const profile = await service.updateProfile(userId, merchantId, patch).catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },
  };
}
