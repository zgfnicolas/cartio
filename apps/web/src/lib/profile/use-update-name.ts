'use client';

import {
  profileResponseSchema,
  updateProfileRequestSchema,
  type ProfileResponse,
  type UpdateProfileRequest,
} from '@cartio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { useSessionApiClient } from '@/lib/auth/session-provider';
import { currentUserQueryKey } from '@/lib/auth/use-current-user';

/**
 * Cambia el nombre (`PATCH /me`). El esquema recorta los espacios antes de enviar; la respuesta
 * reemplaza el perfil en la caché, así el saludo se actualiza sin otro `GET /me`. El email no se
 * edita (RN-22).
 */
export function useUpdateName() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: UpdateProfileRequest) =>
      client.patch('/me', {
        auth: true,
        request: updateProfileRequestSchema,
        body: values,
        response: profileResponseSchema,
      }),
    onSuccess: (profile) => {
      queryClient.setQueryData<ProfileResponse>(currentUserQueryKey, profile);
    },
  });
}
