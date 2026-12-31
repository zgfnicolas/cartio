import { homeHighlightsQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createHomeController } from './home.controller.ts';
import type { HomeService } from './home.service.ts';

export const homePaths = {
  base: '/api/v1/home',
  highlights: '/highlights',
} as const;

// 60 s: la misma que `category-leaders`, para que "abierto ahora" no quede viejo.
export const PUBLIC_HOME_MAX_AGE_SECONDS = 60;

const homeCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createHomeRouter(service: HomeService): Router {
  const router = Router();
  const controller = createHomeController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // Público: destacados de la portada (RN-14, RN-15, RN-24, RN-26, RN-41, RN-47).
  router.get(homePaths.highlights, readLimiter, homeCache, async (req, res) => {
    homeHighlightsQuerySchema.parse(req.query);
    const withSession = req.headers.authorization !== undefined || req.headers.cookie !== undefined;
    await controller.highlights(res, withSession ? undefined : PUBLIC_HOME_MAX_AGE_SECONDS);
  });

  return router;
}
