import type { ImageContentType, ReviewPhotoResponse } from '@cartio/shared';
import type { ImageStorage, SignedUpload } from '../../lib/storage/storage.ts';
import type { ReviewPhotoRecord, ReviewPhotosRepository } from './reviews-photos.repository.ts';
import { MAX_REVIEW_PHOTOS, isOwnReviewPhotoPath, nextPhotoSlot } from './reviews-photos.rules.ts';
import { isReviewEditable } from './reviews.rules.ts';

export type ReviewPhotoErrorCode =
  | 'review_not_found'
  | 'review_not_editable'
  | 'review_photo_limit'
  | 'invalid_photo_path'
  | 'photo_not_found';

export class ReviewPhotoError extends Error {
  readonly code: ReviewPhotoErrorCode;

  constructor(code: ReviewPhotoErrorCode) {
    super(code);
    this.code = code;
  }
}

export type ReviewPhotosServiceDeps = {
  repository: Pick<ReviewPhotosRepository, 'findAuthorReview' | 'transaction'>;
  storage: Pick<
    ImageStorage,
    'createSignedUpload' | 'verifyUploadedImage' | 'remove' | 'publicUrl'
  >;
  consumePhotoQuota: (userId: string) => void;
  logger: {
    warn(
      fields: { event: 'review.photo_cleanup_failed'; reviewId: string; errorName: string },
      message: string,
    ): void;
  };
  now?: () => Date;
};

export function createReviewPhotosService({
  repository,
  storage,
  consumePhotoQuota,
  logger,
  now = () => new Date(),
}: ReviewPhotosServiceDeps) {
  // Un archivo que no se pudo borrar queda huérfano, pero la operación del usuario ya se guardó.
  async function removeQuietly(reviewId: string, path: string) {
    try {
      await storage.remove([path]);
    } catch (error) {
      logger.warn(
        {
          event: 'review.photo_cleanup_failed',
          reviewId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'No se pudo borrar una foto de reseña',
      );
    }
  }

  function present({ id, path, sortOrder }: ReviewPhotoRecord): ReviewPhotoResponse {
    return { id, url: storage.publicUrl(path), sortOrder };
  }

  // RN-17: solo el autor, y RN-13: solo mientras la reseña se puede editar.
  async function requireEditableReview(userId: string, reviewId: string) {
    const review = await repository.findAuthorReview(userId, reviewId);
    if (!review) throw new ReviewPhotoError('review_not_found');
    if (!isReviewEditable(review, now())) throw new ReviewPhotoError('review_not_editable');
    return review;
  }

  return {
    async createUpload(
      userId: string,
      reviewId: string,
      contentType: ImageContentType,
    ): Promise<SignedUpload> {
      const review = await requireEditableReview(userId, reviewId);
      if (review.photoCount >= MAX_REVIEW_PHOTOS) throw new ReviewPhotoError('review_photo_limit');
      // RNF-08: el cupo se gasta al firmar, compartido con el avatar y las imágenes del comercio.
      consumePhotoQuota(userId);
      return storage.createSignedUpload({ folder: 'reviews', ownerId: reviewId, contentType });
    },

    async confirm(userId: string, reviewId: string, path: string) {
      if (!isOwnReviewPhotoPath(path, reviewId)) throw new ReviewPhotoError('invalid_photo_path');
      // Antes de tocar Storage se confirma la autoría: nadie valida ni borra archivos ajenos.
      await requireEditableReview(userId, reviewId);
      await storage.verifyUploadedImage(path);

      // Solo se limpia lo subido cuando ya se sabe que es del autor y que no está registrado.
      let ownUnregisteredUpload = false;
      try {
        const result = await repository.transaction(async (tx) => {
          const review = await tx.lockAuthorReview(userId, reviewId);
          if (!review) throw new ReviewPhotoError('review_not_found');
          const photos = await tx.listPhotos(reviewId);
          const existing = photos.find((photo) => photo.path === path);
          if (existing) return { photo: existing, created: false };

          ownUnregisteredUpload = true;
          if (!isReviewEditable(review, now())) throw new ReviewPhotoError('review_not_editable');
          const slot = nextPhotoSlot(photos.map((photo) => photo.sortOrder));
          if (slot === undefined) throw new ReviewPhotoError('review_photo_limit');
          return { photo: await tx.insertPhoto(reviewId, path, slot, now()), created: true };
        });
        return { photo: present(result.photo), created: result.created };
      } catch (error) {
        if (ownUnregisteredUpload) await removeQuietly(reviewId, path);
        throw error;
      }
    },

    async remove(userId: string, reviewId: string, photoId: string): Promise<void> {
      const path = await repository.transaction(async (tx) => {
        const review = await tx.lockAuthorReview(userId, reviewId);
        if (!review) throw new ReviewPhotoError('review_not_found');
        if (!isReviewEditable(review, now())) throw new ReviewPhotoError('review_not_editable');
        const removed = await tx.deletePhoto(reviewId, photoId);
        if (removed === undefined) throw new ReviewPhotoError('photo_not_found');
        return removed;
      });
      // RN-17: el bucket es público; se borra después del commit para que deje de ser accesible.
      await removeQuietly(reviewId, path);
    },
  };
}

export type ReviewPhotosService = ReturnType<typeof createReviewPhotosService>;
