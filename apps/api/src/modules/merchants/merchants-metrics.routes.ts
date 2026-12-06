import { Router, type RequestHandler } from 'express';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createMerchantMetricsController } from './merchants-metrics.controller.ts';
import type { MerchantMetricsService } from './merchants-metrics.service.ts';

export const merchantMetricsPaths = {
  base: '/api/v1/merchants',
  metrics: '/:merchantId/metrics',
} as const;

export function createMerchantMetricsRouter(
  service: MerchantMetricsService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
): Router {
  const router = Router();
  const controller = createMerchantMetricsController(service);
  // docs/roles.md: solo dueño verificado del comercio activo (RN-22, RN-24, RN-27); un empleado recibe 403.
  const ownerOnly = [authenticate, requireMembership(['owner'], findMembership), requireVerified()];

  // docs/sad.md: datos privados del comercio nunca se cachean; acotado a esta ruta para no afectar rutas públicas hermanas.
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.get(merchantMetricsPaths.metrics, noStore, ...ownerOnly, async (req, res) => {
    await controller.get(req.membership?.merchantId, res);
  });

  return router;
}
