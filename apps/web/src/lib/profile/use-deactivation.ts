'use client';

import { deactivateAccountRequestSchema, type DeactivateAccountRequest } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

/**
 * Baja del Usuario (`POST /me/deactivate`, RN-23). Manda solo la contraseña y la elección sobre
 * las reseñas. Con `204` la API ya borró la cookie: acá se borran el token, la marca y la caché, y
 * se avisa a las otras pestañas. Con un error la sesión sigue como estaba.
 */
export function useDeactivation() {
  const client = useSessionApiClient();
  const { clearLocalSession } = useSession();
  return useMutation({
    mutationFn: (values: DeactivateAccountRequest) =>
      client.post('/me/deactivate', {
        auth: true,
        request: deactivateAccountRequestSchema,
        body: values,
      }),
    onSuccess: () => {
      clearLocalSession();
    },
  });
}
