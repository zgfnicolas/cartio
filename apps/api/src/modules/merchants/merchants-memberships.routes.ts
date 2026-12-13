import { merchantMembershipsQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createMerchantMembershipsController } from './merchants-memberships.controller.ts';
import type { MerchantMembershipsService } from './merchants-memberships.service.ts';

export const merchantMembershipsPath = '/merchant-memberships';

export function createMerchantMembershipsRouter(
  service: MerchantMembershipsService,
  authenticate: RequestHandler,
) {
  const router = Router();
  const list = createMerchantMembershipsController(service);
  router.get(
    merchantMembershipsPath,
    authenticate,
    requireRole('customer'),
    requireVerified(),
    async (req, res) => {
      merchantMembershipsQuerySchema.parse(req.query);
      await list(req.user?.id, res);
    },
  );
  return router;
}
