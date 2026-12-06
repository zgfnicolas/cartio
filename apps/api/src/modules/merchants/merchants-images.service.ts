import type { ImageContentType, MerchantImageKind } from '@cartio/shared';
import { isImagePath, type ImageStorage } from '../../lib/storage/storage.ts';
import type { MerchantRepository } from './merchants.repository.ts';
import { MerchantProfileNotFoundError, toMerchantImages } from './merchants.service.ts';

export class InvalidMerchantImagePathError extends Error {}

type Dependencies = {
  repository: Pick<MerchantRepository, 'imageTransaction'>;
  storage: ImageStorage;
  consumePhotoQuota: (userId: string) => void;
  logger: {
    warn: (
      fields: { event: string; merchantId: string; path: string; errorName: string },
      message: string,
    ) => void;
  };
  now?: () => Date;
};

export function createMerchantImagesService({
  repository,
  storage,
  consumePhotoQuota,
  logger,
  now = () => new Date(),
}: Dependencies) {
  async function removeIfUnreferenced(merchantId: string, path: string | null) {
    if (!path || !isImagePath(path) || !path.startsWith(`merchants/${merchantId}/`)) return;
    try {
      await repository.imageTransaction(async (transaction) => {
        // El mismo bloqueo que usa la confirmación evita borrar una ruta que vuelva a quedar vigente.
        const images = await transaction.lockMerchantImages(merchantId);
        if (images?.logoPath !== path && images?.coverPath !== path) await storage.remove([path]);
      });
    } catch (error) {
      logger.warn(
        {
          event: 'merchant.image_cleanup_failed',
          merchantId,
          path,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'No se pudo limpiar una imagen del comercio',
      );
    }
  }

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

      let verifiedUpload = false;
      const { images, previous } = await repository
        .imageTransaction(async (transaction) => {
          const current = await transaction.lockOwnedMerchant(userId, merchantId);
          if (!current) throw new MerchantProfileNotFoundError();

          const previous = kind === 'logo' ? current.logoPath : current.coverPath;
          if (previous === path) return { images: current, previous: null };

          await storage.verifyUploadedImage(path);
          verifiedUpload = true;
          const images = await transaction.setImagePath(merchantId, kind, path, now());
          if (!images) throw new MerchantProfileNotFoundError();
          return { images, previous };
        })
        .catch(async (error: unknown) => {
          if (verifiedUpload) await removeIfUnreferenced(merchantId, path);
          throw error;
        });

      await removeIfUnreferenced(merchantId, previous);
      return toMerchantImages(images, storage);
    },
  };
}

export type MerchantImagesService = ReturnType<typeof createMerchantImagesService>;
