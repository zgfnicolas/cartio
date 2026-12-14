import { isImagePath, type ImageStorage } from '../../lib/storage/storage.ts';
import type { DeactivationPhoto } from './auth-deactivation.repository.ts';

export type DeactivationCleanupDeps = {
  storage: Pick<ImageStorage, 'publicUrl' | 'remove'>;
  logger: {
    warn(
      fields: {
        event: 'account.deactivation_photo_cleanup_failed';
        folder: DeactivationPhoto['folder'];
        ownerId: string;
        path?: string;
        errorName: string;
      },
      message: string,
    ): void;
  };
};

function photoPath({ folder, ownerId, reference }: DeactivationPhoto): string | undefined {
  // El avatar guarda la ruta. Las reseñas también pueden tener la URL pública del bucket.
  const candidate =
    folder === 'reviews' && !isImagePath(reference)
      ? URL.parse(reference)?.pathname.split('/').slice(-3).join('/')
      : reference;
  if (candidate && isImagePath(candidate) && candidate.startsWith(`${folder}/${ownerId}/`)) {
    return candidate;
  }
  return undefined;
}

export async function removeDeactivationPhotos(
  photos: readonly DeactivationPhoto[],
  { storage, logger }: DeactivationCleanupDeps,
): Promise<void> {
  for (const photo of photos) {
    const path = photoPath(photo);
    try {
      if (!path || (path !== photo.reference && storage.publicUrl(path) !== photo.reference)) {
        throw new Error('La foto no corresponde a su ruta en Storage');
      }
      await storage.remove([path]);
    } catch (error) {
      // La cuenta ya está dada de baja. El log identifica el objeto para la recuperación manual.
      logger.warn(
        {
          event: 'account.deactivation_photo_cleanup_failed',
          folder: photo.folder,
          ownerId: photo.ownerId,
          ...(path && { path }),
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'Quedó pendiente borrar una foto de una cuenta dada de baja',
      );
    }
  }
}
