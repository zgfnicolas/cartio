import { menuItemCatalogQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMenuCatalogController } from './menu-catalog.controller.ts';
import type { MenuCatalogService } from './menu-catalog.service.ts';

export const menuCatalogPaths = {
  base: '/api/v1/menu-items',
  list: '/',
} as const;

export const PUBLIC_MENU_CATALOG_MAX_AGE_SECONDS = 30;

const catalogCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createMenuCatalogRouter(service: MenuCatalogService): Router {
  const router = Router();
  const controller = createMenuCatalogController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // Público: platos disponibles de comercios activos (RN-14, RN-15, RN-24, RN-26, RN-40, RN-41).
  router.get(menuCatalogPaths.list, readLimiter, catalogCache, async (req, res) => {
    const withSession = req.headers.authorization !== undefined || req.headers.cookie !== undefined;
    const query = menuItemCatalogQuerySchema.parse(req.query);
    await controller.list(
      query,
      res,
      withSession ? undefined : PUBLIC_MENU_CATALOG_MAX_AGE_SECONDS,
    );
  });

  return router;
}
