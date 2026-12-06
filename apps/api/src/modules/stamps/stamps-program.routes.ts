import { updateStampProgramRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createStampProgramController } from './stamps-program.controller.ts';
import type { StampProgramService } from './stamps-program.service.ts';

export const stampProgramPaths = {
  base: '/api/v1/merchants',
  program: '/:merchantId/stamp-program',
} as const;

export function createStampProgramRouter(
  service: StampProgramService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
): Router {
  const router = Router();
  const controller = createStampProgramController(service);
  // docs/roles.md: solo el dueño verificado del comercio activo (RN-06, RN-22, RN-24, RN-27);
  // un empleado recibe 403.
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];

  // docs/sad.md: datos privados del comercio, nunca se cachean.
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.get(stampProgramPaths.program, noStore, ...ownerOnly, async (req, res) => {
    await controller.get(req.membership?.merchantId, res);
  });

  router.put(stampProgramPaths.program, noStore, ...ownerOnly, async (req, res) => {
    const { expirationDays } = updateStampProgramRequestSchema.parse(req.body);
    await controller.update(req.user?.id, req.membership?.merchantId, expirationDays, res);
  });

  return router;
}
