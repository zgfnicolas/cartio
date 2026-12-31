import type { ImageContentType, ProfileResponse } from '@cartio/shared';
import { isImagePath, type ImageStorage, type SignedUpload } from '../../lib/storage/storage.ts';
import { isDemoAccountEmail } from './auth-sessions.service.ts';
import type { ProfileRecord, ProfileRepository } from './auth-profile.repository.ts';

type ProfileErrorCode = 'profile_not_found' | 'invalid_photo_path';

export class ProfileError extends Error {
  readonly code: ProfileErrorCode;

  constructor(code: ProfileErrorCode) {
    super(code);
    this.code = code;
  }
}

type ProfileServiceDeps = {
  repository: ProfileRepository;
  storage: Pick<
    ImageStorage,
    'createSignedUpload' | 'verifyUploadedImage' | 'remove' | 'publicUrl'
  >;
  consumePhotoQuota: (userId: string) => void;
  logger: {
    warn(
      fields: { event: 'profile.photo_cleanup_failed'; userId: string; errorName: string },
      message: string,
    ): void;
  };
  now?: () => Date;
  demoMode?: boolean;
};

export function createProfileService({
  repository,
  storage,
  consumePhotoQuota,
  logger,
  now = () => new Date(),
  demoMode = false,
}: ProfileServiceDeps) {
  function toProfile(user: ProfileRecord | undefined): ProfileResponse {
    if (!user) throw new ProfileError('profile_not_found');
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
      // RN-46: las cuentas de demo con el modo demo activo las comparten varias personas.
      sharedAccount: demoMode && isDemoAccountEmail(user.email),
      photoUrl: user.photoPath === null ? null : publicUrlOrNull(user.photoPath),
    };
  }

  // Sin Storage configurado, el perfil responde igual y la foto sale como null: ver y editar
  // el perfil no dependen del almacenamiento.
  function publicUrlOrNull(path: string): string | null {
    try {
      return storage.publicUrl(path);
    } catch {
      return null;
    }
  }

  // Un archivo que no se pudo borrar queda huérfano, pero la operación del usuario ya se guardó.
  async function removeQuietly(userId: string, path: string) {
    try {
      await storage.remove([path]);
    } catch (error) {
      logger.warn(
        {
          event: 'profile.photo_cleanup_failed',
          userId,
          errorName: error instanceof Error ? error.name : 'UnknownError',
        },
        'No se pudo borrar una foto de perfil',
      );
    }
  }

  async function replacePhoto(userId: string, photoPath: string | null) {
    const { user, previous } = await repository.transaction(async (tx) => {
      const current = await tx.lockActiveUser(userId);
      if (!current) throw new ProfileError('profile_not_found');
      return {
        user: await tx.setPhotoPath(userId, photoPath, now()),
        previous: current.photoPath,
      };
    });
    // Se borra después del commit: si la transacción falla, la foto anterior sigue sirviendo.
    if (previous !== null && previous !== photoPath) await removeQuietly(userId, previous);
    return user;
  }

  return {
    async getProfile(userId: string): Promise<ProfileResponse> {
      return toProfile(await repository.findProfile(userId));
    },

    async updateName(userId: string, name: string): Promise<ProfileResponse> {
      return toProfile(await repository.updateName(userId, name, now()));
    },

    async createPhotoUpload(userId: string, contentType: ImageContentType): Promise<SignedUpload> {
      consumePhotoQuota(userId);
      // RN-17: la ruta la arma el servidor con el id de la sesión, nunca con datos del cliente.
      return storage.createSignedUpload({ folder: 'avatars', ownerId: userId, contentType });
    },

    async confirmPhoto(userId: string, path: string): Promise<ProfileResponse> {
      // RN-17: solo se acepta una ruta de avatar firmada para este mismo usuario.
      if (!isImagePath(path) || !path.startsWith(`avatars/${userId}/`)) {
        throw new ProfileError('invalid_photo_path');
      }
      await storage.verifyUploadedImage(path);
      try {
        return toProfile(await replacePhoto(userId, path));
      } catch (error) {
        // La fila no cambió: lo subido no lo referencia nadie y se borra para no dejar basura.
        await removeQuietly(userId, path);
        throw error;
      }
    },

    async removePhoto(userId: string): Promise<void> {
      await replacePhoto(userId, null);
    },
  };
}

export type ProfileService = ReturnType<typeof createProfileService>;
