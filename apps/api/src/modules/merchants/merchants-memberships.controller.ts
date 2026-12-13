import { merchantMembershipsResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import type { MerchantMembershipsService } from './merchants-memberships.service.ts';

export function createMerchantMembershipsController(service: MerchantMembershipsService) {
  return async (userId: string | undefined, res: Response) => {
    if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
    res.status(200).json(merchantMembershipsResponseSchema.parse(await service.list(userId)));
  };
}
