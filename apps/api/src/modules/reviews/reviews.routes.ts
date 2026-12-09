import {
  createReviewRequestSchema,
  reviewParamsSchema,
  updateReviewRequestSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createReviewsController } from './reviews.controller.ts';
import type { ReviewsService } from './reviews.service.ts';

export const reviewPaths = {
  base: '/api/v1/reviews',
  create: '/',
  review: '/:reviewId',
} as const;

export function createReviewsRouter(service: ReviewsService, authenticate: RequestHandler): Router {
  const router = Router();
  const controller = createReviewsController(service, reviewPaths.base);
  // docs/roles.md: solo clientes verificados (RN-22, RN-23, RN-27); RN-08 se valida en el servicio.
  const verifiedCustomer = [authenticate, requireRole('customer'), requireVerified()];
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.post(reviewPaths.create, noStore, ...verifiedCustomer, async (req, res) => {
    const input = createReviewRequestSchema.parse(req.body);
    await controller.create(req.user?.id, input, res);
  });

  // RN-16: el autor ve su reseña aunque esté oculta; para cualquier otro es 404.
  router.get(reviewPaths.review, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.get(req.user?.id, reviewId.toLowerCase(), res);
  });

  // RN-13: solo el autor; la autoría, las 48 h y el estado los valida el servicio.
  router.patch(reviewPaths.review, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    const input = updateReviewRequestSchema.parse(req.body);
    await controller.update(req.user?.id, reviewId.toLowerCase(), input, res);
  });

  router.delete(reviewPaths.review, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.remove(req.user?.id, reviewId.toLowerCase(), res);
  });

  return router;
}
