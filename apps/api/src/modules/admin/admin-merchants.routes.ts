import { createMerchantRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import {
  createAdminMerchantController,
  type AdminMerchantControllerDeps,
} from './admin-merchants.controller.ts';

export const adminMerchantPaths = { base: '/api/v1/admin', merchants: '/merchants' } as const;

export function createAdminMerchantRouter(
  deps: AdminMerchantControllerDeps & { authenticate: RequestHandler },
) {
  const router = Router();
  const createMerchant = createAdminMerchantController(deps);
  router.post(
    adminMerchantPaths.merchants,
    deps.authenticate,
    requireRole('admin'),
    async (req, res) => {
      await createMerchant(createMerchantRequestSchema.parse(req.body), res);
    },
  );
  return router;
}
