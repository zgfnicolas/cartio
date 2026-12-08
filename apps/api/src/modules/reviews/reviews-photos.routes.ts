import {
  confirmPhotoRequestSchema,
  photoUploadRequestSchema,
  reviewPhotoItemParamsSchema,
  reviewPhotoParamsSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createReviewPhotosController } from './reviews-photos.controller.ts';
import type { ReviewPhotosService } from './reviews-photos.service.ts';

export const reviewPhotoPaths = {
  base: '/api/v1/reviews',
  photos: '/:reviewId/photos',
  uploadUrl: '/:reviewId/photos/upload-url',
  photo: '/:reviewId/photos/:photoId',
} as const;

export function createReviewPhotosRouter(
  service: ReviewPhotosService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createReviewPhotosController(service);
  // docs/roles.md: el autor es un cliente verificado (RN-22, RN-27); la autoría la valida el servicio.
  const verifiedCustomer = [authenticate, requireRole('customer'), requireVerified()];
  const noStore: RequestHandler = (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  };

  router.post(reviewPhotoPaths.uploadUrl, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewPhotoParamsSchema.parse(req.params);
    const { contentType } = photoUploadRequestSchema.parse(req.body);
    await controller.createUpload(req.user?.id, reviewId.toLowerCase(), contentType, res);
  });

  router.post(reviewPhotoPaths.photos, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId } = reviewPhotoParamsSchema.parse(req.params);
    const { path } = confirmPhotoRequestSchema.parse(req.body);
    await controller.confirm(req.user?.id, reviewId.toLowerCase(), path, res);
  });

  router.delete(reviewPhotoPaths.photo, noStore, ...verifiedCustomer, async (req, res) => {
    const { reviewId, photoId } = reviewPhotoItemParamsSchema.parse(req.params);
    await controller.remove(req.user?.id, reviewId.toLowerCase(), photoId.toLowerCase(), res);
  });

  return router;
}
