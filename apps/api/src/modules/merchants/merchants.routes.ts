import {
  confirmPhotoRequestSchema,
  merchantImageKindSchema,
  merchantSlugSchema,
  photoUploadRequestSchema,
  replaceOpeningHoursRequestSchema,
  updateMerchantProfileRequestSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireMembership, requireVerified } from '../../middlewares/authorization.ts';
import type { MerchantImagesService } from './merchants-images.service.ts';
import { createMerchantController } from './merchants.controller.ts';
import type { MerchantService } from './merchants.service.ts';

export const merchantPaths = {
  base: '/api/v1/merchants',
  publicProfile: '/:slug',
  ownedProfile: '/:merchantId',
  ownerProfile: '/:merchantId/owner-profile',
  hours: '/:merchantId/hours',
  image: '/:merchantId/images/:kind',
  imageUploadUrl: '/:merchantId/images/:kind/upload-url',
} as const;

export function createMerchantRouter(
  service: MerchantService,
  authenticate: RequestHandler,
  images: MerchantImagesService,
) {
  const router = Router();
  const controller = createMerchantController(service, images);
  const requireOwner = requireMembership(['owner'], (userId, merchantId) =>
    service.findMembership(userId, merchantId),
  );
  const ownerOnly = [authenticate, requireOwner, requireVerified()];

  router.get(merchantPaths.ownerProfile, ...ownerOnly, async (req, res) => {
    await controller.getOwnedProfile(req.user?.id, req.membership?.merchantId, res);
  });

  router.get(merchantPaths.publicProfile, async (req, res) => {
    const slug = merchantSlugSchema.safeParse(req.params.slug);
    await controller.getPublicProfile(slug.data, res);
  });

  router.patch(merchantPaths.ownedProfile, ...ownerOnly, async (req, res) => {
    const patch = updateMerchantProfileRequestSchema.parse(req.body);
    await controller.updateProfile(req.user?.id, req.membership?.merchantId, patch, res);
  });

  router.put(merchantPaths.hours, ...ownerOnly, async (req, res) => {
    const { openingHours } = replaceOpeningHoursRequestSchema.parse(req.body);
    await controller.replaceHours(req.user?.id, req.membership?.merchantId, openingHours, res);
  });

  router.post(merchantPaths.imageUploadUrl, ...ownerOnly, async (req, res) => {
    const kind = merchantImageKindSchema.parse(req.params.kind);
    const { contentType } = photoUploadRequestSchema.parse(req.body);
    await controller.createImageUpload(
      req.user?.id,
      req.membership?.merchantId,
      kind,
      contentType,
      res,
    );
  });

  router.put(merchantPaths.image, ...ownerOnly, async (req, res) => {
    const kind = merchantImageKindSchema.parse(req.params.kind);
    const { path } = confirmPhotoRequestSchema.parse(req.body);
    await controller.confirmImage(req.user?.id, req.membership?.merchantId, kind, path, res);
  });

  return router;
}
