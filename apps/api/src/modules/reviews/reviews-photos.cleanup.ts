import type { ImageStorage } from '../../lib/storage/storage.ts';

export type ReviewPhotoCleanupLogger = {
  warn(
    fields: { event: 'review.photo_cleanup_failed'; reviewId: string; errorName: string },
    message: string,
  ): void;
};

// RN-17: el bucket es público, así que se borran los archivos después del commit para que dejen de
// ser accesibles. Un archivo que no se pudo borrar queda huérfano, pero la operación ya se guardó.
export async function removeReviewPhotoFiles(
  storage: Pick<ImageStorage, 'remove'>,
  logger: ReviewPhotoCleanupLogger,
  reviewId: string,
  paths: readonly string[],
): Promise<void> {
  if (paths.length === 0) return;
  try {
    await storage.remove(paths);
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
