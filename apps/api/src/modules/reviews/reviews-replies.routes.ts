import { reviewParamsSchema, reviewReplyRequestSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createReviewRepliesController } from './reviews-replies.controller.ts';
import type { ReviewRepliesService } from './reviews-replies.service.ts';

export const reviewReplyPaths = {
  base: '/api/v1/reviews',
  reply: '/:reviewId/reply',
} as const;

export function createReviewRepliesRouter(
  service: ReviewRepliesService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createReviewRepliesController(service);
  // docs/roles.md: el dueño es un usuario con rol global customer y email verificado (RN-22, RN-27);
  // la membresía de dueño del comercio reseñado la valida el servicio (RN-18).
  const verifiedUser = [authenticate, requireRole('customer'), requireVerified()];
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.post(reviewReplyPaths.reply, noStore, ...verifiedUser, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    const input = reviewReplyRequestSchema.parse(req.body);
    await controller.create(req.user?.id, reviewId.toLowerCase(), input, res);
  });

  router.patch(reviewReplyPaths.reply, noStore, ...verifiedUser, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    const input = reviewReplyRequestSchema.parse(req.body);
    await controller.update(req.user?.id, reviewId.toLowerCase(), input, res);
  });

  router.delete(reviewReplyPaths.reply, noStore, ...verifiedUser, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.remove(req.user?.id, reviewId.toLowerCase(), res);
  });

  return router;
}
