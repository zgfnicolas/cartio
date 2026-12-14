'use client';

import { deactivateAccountRequestSchema, type DeactivateAccountRequest } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

export type DeactivationOptions = {
  /**
   * Se llama con el `204`, justo antes de cerrar la sesión local. La pantalla de baja lo usa para
   * mostrar el estado final antes de que `RequireSession` vea que no hay sesión y mande al login.
   */
  onDeactivated?: (() => void) | undefined;
};

/**
 * Baja del Usuario (`POST /me/deactivate`, RN-23). Manda solo la contraseña y la elección sobre
 * las reseñas. Con `204` la API ya borró la cookie: acá se borran el token, la marca y la caché, y
 * se avisa a las otras pestañas. Con un error la sesión sigue como estaba.
 */
export function useDeactivation({ onDeactivated }: DeactivationOptions = {}) {
  const client = useSessionApiClient();
  const { clearLocalSession } = useSession();
  return useMutation({
    // La contraseña viaja en las variables de la mutación: sin `gcTime: 0`, la caché las guardaría
    // unos 5 minutos después de que se desmonta el formulario.
    gcTime: 0,
    mutationFn: (values: DeactivateAccountRequest) =>
      client.post('/me/deactivate', {
        auth: true,
        request: deactivateAccountRequestSchema,
        body: values,
      }),
    onSuccess: () => {
      onDeactivated?.();
      clearLocalSession();
    },
  });
}
