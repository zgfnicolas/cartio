'use client';

// Foto de perfil (plan #74, decisiones 5 y 6). Subir es un recorrido de tres pasos:
//   1. `POST /me/photo/upload-url`: la API elige la ruta y cobra el cupo (RNF-08, 20 por día);
//   2. `PUT` del archivo a Storage con la URL firmada (otro origen, sin credenciales);
//   3. `PUT /me/photo`: la API verifica lo subido (RN-17) y lo guarda en el perfil.
// Un error en el paso 2 o 3 no se reintenta solo, para no gastar cupo de más.

import {
  confirmPhotoRequestSchema,
  photoUploadRequestSchema,
  photoUploadResponseSchema,
  profileResponseSchema,
  type ProfileResponse,
} from '@cartio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useSessionApiClient } from '@/lib/auth/session-provider';
import { currentUserQueryKey } from '@/lib/auth/use-current-user';
import { prepareImage as defaultPrepareImage, type PrepareImage } from '@/lib/images/prepare-image';
import {
  uploadToSignedUrl as defaultUploadToSignedUrl,
  type UploadToSignedUrl,
} from '@/lib/images/upload-to-signed-url';

export type ProfilePhotoDeps = {
  /** Reduce y recorta la imagen en el celular. En los tests, un doble: jsdom no tiene canvas. */
  prepareImage?: PrepareImage;
  /** Sube el archivo a Storage. */
  uploadToSignedUrl?: UploadToSignedUrl;
};

export function useProfilePhoto({
  prepareImage = defaultPrepareImage,
  uploadToSignedUrl = defaultUploadToSignedUrl,
}: ProfilePhotoDeps = {}) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();

  const upload = useMutation({
    /** Rechaza con `ApiError`; una imagen que no sirve, antes de ir a la red. */
    mutationFn: async (file: Blob): Promise<ProfileResponse> => {
      const image = await prepareImage(file);
      const target = await client.post('/me/photo/upload-url', {
        auth: true,
        request: photoUploadRequestSchema,
        body: { contentType: image.contentType },
        response: photoUploadResponseSchema,
      });
      await uploadToSignedUrl({
        uploadUrl: target.uploadUrl,
        blob: image.blob,
        contentType: image.contentType,
      });
      return client.put('/me/photo', {
        auth: true,
        request: confirmPhotoRequestSchema,
        body: { path: target.path },
        response: profileResponseSchema,
      });
    },
    onSuccess: (profile) => {
      queryClient.setQueryData<ProfileResponse>(currentUserQueryKey, profile);
    },
  });

  const remove = useMutation({
    mutationFn: () => client.delete('/me/photo', { auth: true }),
    onSuccess: () => {
      queryClient.setQueryData<ProfileResponse>(currentUserQueryKey, (profile) =>
        profile ? { ...profile, photoUrl: null } : profile,
      );
    },
  });

  return { upload, remove };
}
