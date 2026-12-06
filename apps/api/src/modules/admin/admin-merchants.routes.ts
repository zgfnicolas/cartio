import {
  adminMerchantListQuerySchema,
  createMerchantRequestSchema,
  transferMerchantRequestSchema,
  updateAdminMerchantRequestSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireRole } from '../../middlewares/authorization.ts';
import {
  createAdminMerchantController,
  type AdminMerchantControllerDeps,
} from './admin-merchants.controller.ts';

export const adminMerchantPaths = {
  base: '/api/v1/admin',
  merchants: '/merchants',
  merchant: '/merchants/:merchantId',
  transfer: '/merchants/:merchantId/transfer',
  deactivate: '/merchants/:merchantId/deactivate',
  reactivate: '/merchants/:merchantId/reactivate',
} as const;

export function createAdminMerchantRouter(
  deps: AdminMerchantControllerDeps & { authenticate: RequestHandler },
) {
  const router = Router();
  const controller = createAdminMerchantController(deps);
  const adminOnly = [deps.authenticate, requireRole('admin')] as const;

  router.post(adminMerchantPaths.merchants, ...adminOnly, async (req, res) => {
    await controller.create(createMerchantRequestSchema.parse(req.body), res);
  });

  router.get(adminMerchantPaths.merchants, ...adminOnly, async (req, res) => {
    await controller.list(adminMerchantListQuerySchema.parse(req.query), res);
  });

  router.get(adminMerchantPaths.merchant, ...adminOnly, async (req, res) => {
    const merchantId = z.uuid().parse(req.params.merchantId);
    await controller.getById(merchantId, res);
  });

  router.patch(adminMerchantPaths.merchant, ...adminOnly, async (req, res) => {
    const merchantId = z.uuid().parse(req.params.merchantId);
    const patch = updateAdminMerchantRequestSchema.parse(req.body);
    await controller.update(req.user?.id, merchantId, patch, res);
  });

  router.post(adminMerchantPaths.transfer, ...adminOnly, async (req, res) => {
    const merchantId = z.uuid().parse(req.params.merchantId);
    const input = transferMerchantRequestSchema.parse(req.body);
    await controller.transfer(req.user?.id, merchantId, input, res);
  });

  router.post(adminMerchantPaths.deactivate, ...adminOnly, async (req, res) => {
    const merchantId = z.uuid().parse(req.params.merchantId);
    await controller.deactivate(req.user?.id, merchantId, res);
  });

  router.post(adminMerchantPaths.reactivate, ...adminOnly, async (req, res) => {
    const merchantId = z.uuid().parse(req.params.merchantId);
    await controller.reactivate(req.user?.id, merchantId, res);
  });

  return router;
}
