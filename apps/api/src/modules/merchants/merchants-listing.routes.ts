import { merchantListQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RateLimitError } from '../../middlewares/problem.ts';
import { createMerchantListingController } from './merchants-listing.controller.ts';
import type { MerchantListingService } from './merchants-listing.service.ts';

export const merchantListingPaths = {
  base: '/api/v1/merchants',
  list: '/',
} as const;

// docs/sad.md: un listado público puede llevar un max-age corto, pero todo pedido que llega con
// sesión (Authorization o cookie) va con no-store. 60 s sigue siendo honesto con "abierto ahora".
export const PUBLIC_LISTING_MAX_AGE_SECONDS = 60;

// Los errores nunca se cachean: el max-age se fija solo al responder 200 (en el controller).
const listingCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createMerchantListingRouter(service: MerchantListingService): Router {
  const router = Router();
  const controller = createMerchantListingController(service);
  const readLimiter = rateLimit({
    windowMs: 60_000,
    limit: 60,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new RateLimitError(60)),
  });

  // docs/roles.md: ver comercios activos es público, también para visitantes sin sesión.
  router.get(merchantListingPaths.list, readLimiter, listingCache, async (req, res) => {
    const withSession = req.headers.authorization !== undefined || req.headers.cookie !== undefined;
    const query = merchantListQuerySchema.parse(req.query);
    await controller.list(query, res, withSession ? undefined : PUBLIC_LISTING_MAX_AGE_SECONDS);
  });

  return router;
}
