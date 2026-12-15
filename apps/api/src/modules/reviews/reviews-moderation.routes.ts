import { reviewFlagItemParamsSchema, reviewParamsSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import { createReviewModerationController } from './reviews-moderation.controller.ts';
import type { ReviewModerationService } from './reviews-moderation.service.ts';

export const reviewModerationPaths = {
  base: '/api/v1/admin',
  flags: '/review-flags',
  moderation: '/review-moderation',
  flagAccept: '/review-flags/:flagId/accept',
  flagReject: '/review-flags/:flagId/reject',
  hide: '/reviews/:reviewId/hide',
  restore: '/reviews/:reviewId/restore',
} as const;

export function createReviewModerationRouter(
  service: ReviewModerationService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createReviewModerationController(service);
  const adminOnly = [authenticate, requireRole('admin')] as const;

  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  // RN-16: la moderación es solo del admin (roles.md); el servicio valida estados y reglas.
  router.get(reviewModerationPaths.moderation, noStore, ...adminOnly, async (req, res) => {
    await controller.listModerationReviews(req.query, res);
  });

  router.get(reviewModerationPaths.flags, noStore, ...adminOnly, async (req, res) => {
    await controller.list(req.query, res);
  });

  router.post(reviewModerationPaths.flagAccept, noStore, ...adminOnly, async (req, res) => {
    const { flagId } = reviewFlagItemParamsSchema.parse(req.params);
    await controller.accept(req.user?.id, flagId.toLowerCase(), res);
  });

  router.post(reviewModerationPaths.flagReject, noStore, ...adminOnly, async (req, res) => {
    const { flagId } = reviewFlagItemParamsSchema.parse(req.params);
    await controller.reject(req.user?.id, flagId.toLowerCase(), res);
  });

  router.post(reviewModerationPaths.hide, noStore, ...adminOnly, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.hide(req.user?.id, reviewId.toLowerCase(), req.body, res);
  });

  router.post(reviewModerationPaths.restore, noStore, ...adminOnly, async (req, res) => {
    const { reviewId } = reviewParamsSchema.parse(req.params);
    await controller.restore(req.user?.id, reviewId.toLowerCase(), res);
  });

  return router;
}
