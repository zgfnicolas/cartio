import { merchantSlugSchema, updateMerchantProfileRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireMembership, requireVerified } from '../../middlewares/authorization.ts';
import { createMerchantController } from './merchants.controller.ts';
import type { MerchantService } from './merchants.service.ts';

export const merchantPaths = {
  base: '/api/v1/merchants',
  publicProfile: '/:slug',
  ownedProfile: '/:merchantId',
} as const;

export function createMerchantRouter(service: MerchantService, authenticate: RequestHandler) {
  const router = Router();
  const controller = createMerchantController(service);
  const requireOwner = requireMembership(['owner'], (userId, merchantId) =>
    service.findMembership(userId, merchantId),
  );

  router.get(merchantPaths.publicProfile, async (req, res) => {
    const slug = merchantSlugSchema.safeParse(req.params.slug);
    await controller.getPublicProfile(slug.data, res);
  });

  router.patch(
    merchantPaths.ownedProfile,
    authenticate,
    requireOwner,
    requireVerified(),
    async (req, res) => {
      const patch = updateMerchantProfileRequestSchema.parse(req.body);
      await controller.updateProfile(req.user?.id, req.membership?.merchantId, patch, res);
    },
  );

  return router;
}
