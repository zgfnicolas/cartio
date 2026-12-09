import { reviewParamsSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createReviewFlagsController } from './reviews-flags.controller.ts';
import type { ReviewFlagsService } from './reviews-flags.service.ts';

export const reviewFlagPaths = {
  base: '/api/v1/reviews',
  flags: '/:reviewId/flags',
} as const;

export function createReviewFlagsRouter(
  service: ReviewFlagsService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createReviewFlagsController(service);
  const verifiedCustomer = [authenticate, requireRole('customer'), requireVerified()];

  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  // RN-16: cualquier cliente verificado denuncia (también dueños y empleados); el admin no (RN-27).
  router.post(reviewFlagPaths.flags, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.create(req.user?.id, reviewId.toLowerCase(), req.body, res);
  });

  return router;
}
