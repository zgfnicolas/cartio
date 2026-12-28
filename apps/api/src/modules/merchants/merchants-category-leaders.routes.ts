import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMerchantCategoryLeadersController } from './merchants-category-leaders.controller.ts';
import type { MerchantCategoryLeadersService } from './merchants-category-leaders.service.ts';

export const merchantCategoryLeadersPaths = {
  base: '/api/v1/merchants',
  leaders: '/category-leaders',
} as const;

// Rechaza query strings arbitrarias para proteger la caché pública contra cache-busting.
export const emptyCategoryLeadersQuerySchema = z.strictObject({});

// 60 s mantiene honesto el estado "abierto ahora" sin sobrecargar la base pública.
export const PUBLIC_CATEGORY_LEADERS_MAX_AGE_SECONDS = 60;

const categoryLeadersCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createMerchantCategoryLeadersRouter(
  service: MerchantCategoryLeadersService,
): Router {
  const router = Router();
  const controller = createMerchantCategoryLeadersController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // Público: categorías, líder abierto por categoría y podio de sellos (RN-06, RN-07, RN-14, RN-15, RN-24, RN-40, RN-41).
  router.get(
    merchantCategoryLeadersPaths.leaders,
    readLimiter,
    categoryLeadersCache,
    async (req, res) => {
      emptyCategoryLeadersQuerySchema.parse(req.query);
      const withSession =
        req.headers.authorization !== undefined || req.headers.cookie !== undefined;
      await controller.list(res, withSession ? undefined : PUBLIC_CATEGORY_LEADERS_MAX_AGE_SECONDS);
    },
  );

  return router;
}
