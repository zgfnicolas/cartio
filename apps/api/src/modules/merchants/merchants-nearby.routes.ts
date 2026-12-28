import { nearbyMerchantsRequestSchema } from '@cartio/shared';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMerchantNearbyController } from './merchants-nearby.controller.ts';
import type { MerchantNearbyService } from './merchants-nearby.service.ts';

export const merchantNearbyPaths = {
  base: '/api/v1/merchants',
  nearby: '/nearby',
} as const;

export function createMerchantNearbyRouter(service: MerchantNearbyService): Router {
  const router = Router();
  const controller = createMerchantNearbyController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // docs/roles.md y docs/sad.md: búsqueda pública por cercanía con ubicación en el cuerpo y siempre no-store.
  router.post(merchantNearbyPaths.nearby, readLimiter, async (req, res) => {
    const input = nearbyMerchantsRequestSchema.parse(req.body);
    await controller.search(input, res);
  });

  return router;
}
