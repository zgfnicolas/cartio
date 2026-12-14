import { addMerchantStaffRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createMerchantStaffController } from './merchants-staff.controller.ts';
import type { MerchantStaffService } from './merchants-staff.service.ts';

export const merchantStaffPaths = {
  staff: '/:merchantId/staff',
  member: '/:merchantId/staff/:userId',
} as const;

export function createMerchantStaffRouter(
  service: MerchantStaffService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
): Router {
  const router = Router();
  const controller = createMerchantStaffController(service);
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];

  router.get(merchantStaffPaths.staff, ...ownerOnly, async (req, res) => {
    await controller.list({ ownerId: req.user?.id, merchantId: req.membership?.merchantId }, res);
  });

  router.post(merchantStaffPaths.staff, ...ownerOnly, async (req, res) => {
    const { email } = addMerchantStaffRequestSchema.parse(req.body);
    await controller.add(
      { ownerId: req.user?.id, merchantId: req.membership?.merchantId },
      email,
      res,
    );
  });

  router.delete(merchantStaffPaths.member, ...ownerOnly, async (req, res) => {
    const userId = z.uuid().parse(req.params.userId);
    await controller.remove(
      { ownerId: req.user?.id, merchantId: req.membership?.merchantId },
      userId,
      res,
    );
  });

  return router;
}
