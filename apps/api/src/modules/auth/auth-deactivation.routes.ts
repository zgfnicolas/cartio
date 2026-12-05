import { deactivateAccountRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import { createDeactivationController } from './auth-deactivation.controller.ts';
import type { DeactivationService } from './auth-deactivation.service.ts';
import { authUnavailable } from './auth.routes.ts';

export const deactivateAccountPath = '/deactivate';

export function createDeactivationRouter(
  service: DeactivationService,
  authenticate?: RequestHandler,
) {
  const router = Router();
  const deactivate = createDeactivationController(service);
  router.post(
    deactivateAccountPath,
    authenticate ?? authUnavailable,
    requireRole('customer'),
    async (req, res) => {
      await deactivate(req.user?.id, deactivateAccountRequestSchema.parse(req.body), res);
    },
  );
  return router;
}
