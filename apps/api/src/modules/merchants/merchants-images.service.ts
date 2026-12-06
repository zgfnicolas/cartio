import type { ImageContentType, MerchantImageKind } from '@cartio/shared';
import { isImagePath, type ImageStorage } from '../../lib/storage/storage.ts';
import type { MerchantRepository } from './merchants.repository.ts';
import { MerchantProfileNotFoundError, toMerchantImages } from './merchants.service.ts';

export class InvalidMerchantImagePathError extends Error {}

type Dependencies = {
  repository: Pick<MerchantRepository, 'imageTransaction'>;
  storage: Pick<ImageStorage, 'createSignedUpload' | 'verifyUploadedImage' | 'publicUrl'>;
  consumePhotoQuota: (userId: string) => void;
  now?: () => Date;
};

export function createMerchantImagesService({
  repository,
  storage,
  consumePhotoQuota,
  now = () => new Date(),
}: Dependencies) {
  return {
    createUpload(
      userId: string,
      merchantId: string,
      kind: MerchantImageKind,
      contentType: ImageContentType,
    ) {
      consumePhotoQuota(userId);
      return storage.createSignedUpload({
        folder: 'merchants',
        ownerId: merchantId,
        imageKind: kind,
        contentType,
      });
    },

    async confirmImage(userId: string, merchantId: string, kind: MerchantImageKind, path: string) {
      if (!isImagePath(path) || !path.startsWith(`merchants/${merchantId}/${kind}/`)) {
        throw new InvalidMerchantImagePathError();
      }

      await storage.verifyUploadedImage(path);
      const images = await repository.imageTransaction(async (transaction) => {
        const current = await transaction.lockOwnedMerchant(userId, merchantId);
        if (!current) throw new MerchantProfileNotFoundError();

        const previous = kind === 'logo' ? current.logoPath : current.coverPath;
        if (previous === path) return current;

        const updated = await transaction.setImagePath(merchantId, kind, path, now());
        if (!updated) throw new MerchantProfileNotFoundError();
        return updated;
      });
      return toMerchantImages(images, storage);
    },
  };
}

export type MerchantImagesService = ReturnType<typeof createMerchantImagesService>;
