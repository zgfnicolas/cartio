import { voidVisitRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createVisitVoidController } from './stamps-void.controller.ts';
import type { VisitVoidService } from './stamps-void.service.ts';

export const visitVoidPath = '/:merchantId/visits/:visitId/void';

export function createVisitVoidRouter(
  service: VisitVoidService,
  authenticate: RequestHandler,
  membership: FindMembership,
) {
  const router = Router();
  const controller = createVisitVoidController(service);
  router.post(
    visitVoidPath,
    authenticate,
    requireMembership(['owner'], membership),
    requireVerified(),
    async (req, res) => {
      const visitId = z.uuid().parse(req.params.visitId);
      const { reason } = voidVisitRequestSchema.parse(req.body);
      await controller(req.user?.id, req.membership?.merchantId, visitId, reason, res);
    },
  );
  return router;
}
