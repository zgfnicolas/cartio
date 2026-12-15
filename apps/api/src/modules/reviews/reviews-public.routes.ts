import {
  managedReviewListQuerySchema,
  merchantSlugSchema,
  publicReviewListQuerySchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import {
  createManagedReviewsController,
  createPublicReviewsController,
} from './reviews-public.controller.ts';
import type {
  createManagedReviewsService,
  PublicReviewsService,
} from './reviews-public.service.ts';

export const publicReviewPaths = {
  base: '/api/v1/merchants',
  listByMerchant: '/:slug/reviews',
  management: '/:merchantId/reviews/management',
} as const;

// docs/sad.md: solo las respuestas públicas sin sesión pueden llevar un max-age corto;
// todo pedido con Authorization o Cookie lleva no-store.
export const PUBLIC_REVIEWS_MAX_AGE_SECONDS = 60;

// Los errores nunca se cachean: el max-age se aplica solo en el 200 sin sesión.
const publicReviewsCache: RequestHandler = (_req, res, next) => {
  res.setHeader('Vary', 'Authorization, Cookie');
  res.setHeader('Cache-Control', 'no-store');
  next();
};

export function createPublicReviewsRouter(
  service: PublicReviewsService,
  management?: {
    list: ReturnType<typeof createManagedReviewsService>;
    authenticate: RequestHandler;
    findMembership: FindMembership;
  },
): Router {
  const router = Router();
  const controller = createPublicReviewsController(service);

  if (management) {
    const list = createManagedReviewsController(management.list);
    router.get(
      publicReviewPaths.management,
      publicReviewsCache,
      management.authenticate,
      requireMembership(['owner'], management.findMembership),
      requireVerified(),
      async (req, res) => {
        await list(
          req.user?.id,
          req.membership?.merchantId,
          managedReviewListQuerySchema.parse(req.query),
          res,
        );
      },
    );
  }

  // docs/roles.md: ver reseñas publicadas de comercios activos es público (sin sesión requerida).
  router.get(publicReviewPaths.listByMerchant, publicReviewsCache, async (req, res) => {
    const withSession = req.headers.authorization !== undefined || req.headers.cookie !== undefined;
    const slug = merchantSlugSchema.safeParse(req.params.slug);
    const query = publicReviewListQuerySchema.parse(req.query);
    await controller.listByMerchant(
      slug.data,
      query,
      res,
      withSession ? undefined : PUBLIC_REVIEWS_MAX_AGE_SECONDS,
    );
  });

  return router;
}
