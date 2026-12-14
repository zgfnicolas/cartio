import {
  merchantImagesResponseSchema,
  merchantProfileResponseSchema,
  photoUploadResponseSchema,
  type ImageContentType,
  type MerchantImageKind,
  type OpeningHours,
  type UpdateMerchantProfileRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  InvalidMerchantImagePathError,
  type MerchantImagesService,
} from './merchants-images.service.ts';
import { MerchantProfileNotFoundError, type MerchantService } from './merchants.service.ts';

const notFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof MerchantProfileNotFoundError) throw notFound();
  if (error instanceof InvalidMerchantImagePathError) {
    throw new ApiError(
      400,
      'invalid_image_path',
      'La ruta no corresponde a esta imagen del comercio',
    );
  }
  throw error;
}

export function createMerchantController(service: MerchantService, images: MerchantImagesService) {
  function ownerContext(userId: string | undefined, merchantId: string | undefined) {
    if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
    if (!merchantId) throw notFound();
    return { userId, merchantId: merchantId.toLowerCase() };
  }

  return {
    async getOwnedProfile(
      userId: string | undefined,
      merchantId: string | undefined,
      res: Response,
    ) {
      const owner = ownerContext(userId, merchantId);
      const profile = await service
        .getOwnedProfile(owner.userId, owner.merchantId)
        .catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },
    async getPublicProfile(slug: string | undefined, res: Response) {
      if (!slug) throw notFound();
      const profile = await service.getPublicProfile(slug).catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },

    async updateProfile(
      userId: string | undefined,
      merchantId: string | undefined,
      patch: UpdateMerchantProfileRequest,
      res: Response,
    ) {
      const owner = ownerContext(userId, merchantId);
      const profile = await service
        .updateProfile(owner.userId, owner.merchantId, patch)
        .catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },

    async replaceHours(
      userId: string | undefined,
      merchantId: string | undefined,
      hours: readonly OpeningHours[],
      res: Response,
    ) {
      const owner = ownerContext(userId, merchantId);
      const profile = await service
        .replaceHours(owner.userId, owner.merchantId, hours)
        .catch(toApiError);
      res.status(200).json(merchantProfileResponseSchema.parse(profile));
    },

    async createImageUpload(
      userId: string | undefined,
      merchantId: string | undefined,
      kind: MerchantImageKind,
      contentType: ImageContentType,
      res: Response,
    ) {
      const owner = ownerContext(userId, merchantId);
      const upload = await images.createUpload(owner.userId, owner.merchantId, kind, contentType);
      res.status(201).json(photoUploadResponseSchema.parse(upload));
    },

    async confirmImage(
      userId: string | undefined,
      merchantId: string | undefined,
      kind: MerchantImageKind,
      path: string,
      res: Response,
    ) {
      const owner = ownerContext(userId, merchantId);
      const confirmed = await images
        .confirmImage(owner.userId, owner.merchantId, kind, path)
        .catch(toApiError);
      res.status(200).json(merchantImagesResponseSchema.parse(confirmed));
    },
  };
}
