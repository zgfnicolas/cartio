import { stampCardsResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import type { StampCardsService } from './redemptions-cards.service.ts';

export function createStampCardsController(service: StampCardsService) {
  return async (customerId: string | undefined, res: Response) => {
    if (!customerId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
    res.status(200).json(stampCardsResponseSchema.parse(await service.list(customerId)));
  };
}
