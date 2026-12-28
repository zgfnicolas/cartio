import { merchantMapQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMerchantMapController } from './merchants-map.controller.ts';
import type { MerchantMapService } from './merchants-map.service.ts';

export const merchantMapPaths = {
  base: '/api/v1/merchants',
  map: '/map',
} as const;

// docs/sad.md: ruta pública del viewport con max-age corto; con sesión va siempre con no-store.
export const PUBLIC_MAP_MAX_AGE_SECONDS = 60;

const mapCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createMerchantMapRouter(service: MerchantMapService): Router {
  const router = Router();
  const controller = createMerchantMapController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // docs/roles.md: ver comercios activos es público, también para visitantes sin sesión.
  router.get(merchantMapPaths.map, readLimiter, mapCache, async (req, res) => {
    const withSession = req.headers.authorization !== undefined || req.headers.cookie !== undefined;
    const query = merchantMapQuerySchema.parse(req.query);
    await controller.findInViewport(
      query,
      res,
      withSession ? undefined : PUBLIC_MAP_MAX_AGE_SECONDS,
    );
  });

  return router;
}
