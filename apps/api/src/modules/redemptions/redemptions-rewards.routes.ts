import { createRewardRequestSchema, updateRewardRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createRewardController } from './redemptions-rewards.controller.ts';
import type { RewardService } from './redemptions-rewards.service.ts';

export const rewardPaths = {
  collection: '/:merchantId/rewards',
  item: '/:merchantId/rewards/:rewardId',
} as const;
export const rewardItemParamsSchema = z.object({ merchantId: z.uuid(), rewardId: z.uuid() });
export const rewardQuerySchema = z.strictObject({});

export function createRewardRouter(
  service: RewardService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
) {
  const router = Router();
  const controller = createRewardController(service);
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];
  router.get(rewardPaths.collection, ...ownerOnly, async (req, res) => {
    rewardQuerySchema.parse(req.query);
    await controller.list(req.user?.id, req.membership?.merchantId, res);
  });
  router.post(rewardPaths.collection, ...ownerOnly, async (req, res) => {
    rewardQuerySchema.parse(req.query);
    await controller.create(
      req.user?.id,
      req.membership?.merchantId,
      createRewardRequestSchema.parse(req.body),
      res,
    );
  });
  router.patch(rewardPaths.item, ...ownerOnly, async (req, res) => {
    rewardQuerySchema.parse(req.query);
    const { rewardId } = rewardItemParamsSchema.parse(req.params);
    await controller.update(
      req.user?.id,
      req.membership?.merchantId,
      rewardId,
      updateRewardRequestSchema.parse(req.body),
      res,
    );
  });
  router.delete(rewardPaths.item, ...ownerOnly, async (req, res) => {
    rewardQuerySchema.parse(req.query);
    const { rewardId } = rewardItemParamsSchema.parse(req.params);
    await controller.deactivate(req.user?.id, req.membership?.merchantId, rewardId, res);
  });
  return router;
}
