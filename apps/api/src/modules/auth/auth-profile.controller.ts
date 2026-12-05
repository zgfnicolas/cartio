import {
  photoUploadResponseSchema,
  profileResponseSchema,
  type ConfirmPhotoRequest,
  type PhotoUploadRequest,
  type UpdateProfileRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { ProfileError, type ProfileService } from './auth-profile.service.ts';

export type ProfileControllerDeps = { service: ProfileService };

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

// Un perfil que desaparece entre requireAuth y la consulta es una cuenta dada de baja (RN-23).
function toApiError(error: unknown): never {
  if (!(error instanceof ProfileError)) throw error;
  if (error.code === 'profile_not_found') throw unauthenticated();
  throw new ApiError(400, 'invalid_photo_path', 'La foto no corresponde a una subida tuya');
}

function requireUserId(userId: string | undefined): string {
  if (!userId) throw unauthenticated();
  return userId;
}

export function createProfileController({ service }: ProfileControllerDeps) {
  return {
    async get(userId: string | undefined, res: Response) {
      const profile = await service.getProfile(requireUserId(userId)).catch(toApiError);
      res.status(200).json(profileResponseSchema.parse(profile));
    },

    async update(userId: string | undefined, { name }: UpdateProfileRequest, res: Response) {
      const profile = await service.updateName(requireUserId(userId), name).catch(toApiError);
      res.status(200).json(profileResponseSchema.parse(profile));
    },

    async createPhotoUpload(
      userId: string | undefined,
      { contentType }: PhotoUploadRequest,
      res: Response,
    ) {
      const upload = await service.createPhotoUpload(requireUserId(userId), contentType);
      res.status(201).json(photoUploadResponseSchema.parse(upload));
    },

    async confirmPhoto(userId: string | undefined, { path }: ConfirmPhotoRequest, res: Response) {
      const profile = await service.confirmPhoto(requireUserId(userId), path).catch(toApiError);
      res.status(200).json(profileResponseSchema.parse(profile));
    },

    async removePhoto(userId: string | undefined, res: Response) {
      await service.removePhoto(requireUserId(userId)).catch(toApiError);
      res.status(204).end();
    },
  };
}
