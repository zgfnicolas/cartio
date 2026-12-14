import {
  managedRewardsResponseSchema,
  rewardResponseSchema,
  type CreateRewardRequest,
  type UpdateRewardRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  InvalidRewardNameError,
  RewardMerchantNotFoundError,
  RewardMenuItemNotFoundError,
  RewardNotFoundError,
  type RewardService,
} from './redemptions-rewards.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof InvalidRewardNameError) {
    throw new ApiError(
      400,
      'invalid_reward_name',
      'Ingresá un nombre de recompensa de 2 a 80 caracteres',
    );
  }
  if (error instanceof RewardMerchantNotFoundError) {
    throw new ApiError(404, 'not_found', 'No encontramos este comercio');
  }
  if (error instanceof RewardMenuItemNotFoundError) {
    throw new ApiError(404, 'not_found', 'No encontramos este producto del menú');
  }
  if (error instanceof RewardNotFoundError) {
    throw new ApiError(404, 'not_found', 'No encontramos esta recompensa');
  }
  throw error;
}

function ownerFor(userId: string | undefined, merchantId: string | undefined) {
  if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
  if (!merchantId) throw new ApiError(404, 'not_found', 'No encontramos este comercio');
  return { userId, merchantId };
}

export function createRewardController(service: RewardService) {
  return {
    async list(userId: string | undefined, merchantId: string | undefined, res: Response) {
      const items = await service.list(ownerFor(userId, merchantId)).catch(toApiError);
      res
        .set('Cache-Control', 'no-store')
        .status(200)
        .json(managedRewardsResponseSchema.parse({ items }));
    },
    async create(
      userId: string | undefined,
      merchantId: string | undefined,
      input: CreateRewardRequest,
      res: Response,
    ) {
      const reward = rewardResponseSchema.parse(
        await service.create(ownerFor(userId, merchantId), input).catch(toApiError),
      );
      res
        .location(`/api/v1/merchants/${reward.merchantId}/rewards/${reward.id}`)
        .status(201)
        .json(reward);
    },
    async update(
      userId: string | undefined,
      merchantId: string | undefined,
      id: string,
      input: UpdateRewardRequest,
      res: Response,
    ) {
      const reward = await service
        .update(ownerFor(userId, merchantId), id, input)
        .catch(toApiError);
      res.status(200).json(rewardResponseSchema.parse(reward));
    },
    async deactivate(
      userId: string | undefined,
      merchantId: string | undefined,
      id: string,
      res: Response,
    ) {
      await service.deactivate(ownerFor(userId, merchantId), id).catch(toApiError);
      res.status(204).end();
    },
  };
}
