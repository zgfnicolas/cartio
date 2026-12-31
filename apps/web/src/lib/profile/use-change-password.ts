'use client';

import { changePasswordRequestSchema, type ChangePasswordRequest } from '@cartio/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { accountSessionsQueryKey } from '@/lib/auth/use-account-sessions';
import { useSessionApiClient } from '@/lib/auth/session-provider';

/**
 * Cambia la contraseña con la sesión iniciada (`POST /me/password`, RN-46). La sesión actual sigue
 * abierta, así que no se toca el token. Si se cerraron las otras, la lista de sesiones cambió.
 */
export function useChangePassword() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    // Las contraseñas viajan en las variables: sin `gcTime: 0` la caché las guardaría unos minutos.
    gcTime: 0,
    mutationFn: (values: ChangePasswordRequest) =>
      client.post('/me/password', {
        auth: true,
        request: changePasswordRequestSchema,
        body: values,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: accountSessionsQueryKey }),
  });
}
