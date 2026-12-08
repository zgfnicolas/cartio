import {
  photoUploadResponseSchema,
  reviewPhotoResponseSchema,
  type ImageContentType,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  ReviewPhotoError,
  type ReviewPhotoErrorCode,
  type ReviewPhotosService,
} from './reviews-photos.service.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

function mapReviewPhotoError(code: ReviewPhotoErrorCode): ApiError {
  switch (code) {
    case 'review_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta reseña');
    case 'photo_not_found':
      return new ApiError(404, 'not_found', 'No encontramos esta foto');
    case 'review_not_editable':
      return new ApiError(
        409,
        'review_not_editable',
        'Solo podés cambiar las fotos durante las 48 h siguientes a publicar la reseña',
      );
    case 'review_photo_limit':
      return new ApiError(409, 'review_photo_limit', 'Una reseña puede tener hasta 3 fotos');
    case 'invalid_photo_path':
      return new ApiError(400, 'invalid_photo_path', 'La foto no corresponde a esta reseña');
    default: {
      const exhaustive: never = code;
      throw new Error(`Código de error de foto inesperado: ${String(exhaustive)}`);
    }
  }
}

function toApiError(error: unknown): never {
  if (error instanceof ReviewPhotoError) throw mapReviewPhotoError(error.code);
  throw error;
}

function requireUserId(userId: string | undefined): string {
  if (!userId) throw unauthenticated();
  return userId;
}

export function createReviewPhotosController(service: ReviewPhotosService) {
  return {
    async createUpload(
      userId: string | undefined,
      reviewId: string,
      contentType: ImageContentType,
      res: Response,
    ) {
      const upload = await service
        .createUpload(requireUserId(userId), reviewId, contentType)
        .catch(toApiError);
      res.status(201).json(photoUploadResponseSchema.parse(upload));
    },

    async confirm(userId: string | undefined, reviewId: string, path: string, res: Response) {
      const { photo, created } = await service
        .confirm(requireUserId(userId), reviewId, path)
        .catch(toApiError);
      res.status(created ? 201 : 200).json(reviewPhotoResponseSchema.parse(photo));
    },

    async remove(userId: string | undefined, reviewId: string, photoId: string, res: Response) {
      await service.remove(requireUserId(userId), reviewId, photoId).catch(toApiError);
      res.status(204).end();
    },
  };
}
