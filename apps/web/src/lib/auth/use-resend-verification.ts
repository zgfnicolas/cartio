'use client';

import { registerResponseSchema, resendVerificationRequestSchema } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useSessionApiClient } from '@/lib/auth/session-provider';

/** Cuánto queda trabado el botón después de un reenvío. El cupo real lo pone la API (RN-22). */
export const resendCooldownMs = 60_000;

/**
 * Reenvío del enlace de verificación del email (`POST /auth/resend-verification`, RN-22, #434),
 * con el enfriamiento de 60 s de la interfaz (plan #72, decisión 8). Es público y va por email:
 * lo comparten "Revisá tu email" del registro, el aviso de la navegación y la pantalla de "sin
 * verificar" de Escanear (#208). `resend(email)` no hace nada mientras
 * `coolingDown` es verdadero: el botón se traba con `aria-disabled` y no pierde el foco.
 */
export function useResendVerification() {
  const client = useSessionApiClient();
  const [coolingDown, setCoolingDown] = useState(false);
  const mutation = useMutation({
    mutationFn: (email: string) =>
      client.post('/auth/resend-verification', {
        request: resendVerificationRequestSchema,
        body: { email },
        response: registerResponseSchema,
      }),
    onSuccess: () => setCoolingDown(true),
  });

  useEffect(() => {
    if (!coolingDown) return;
    const timer = setTimeout(() => setCoolingDown(false), resendCooldownMs);
    return () => clearTimeout(timer);
  }, [coolingDown]);

  const { mutate } = mutation;

  return {
    resend: (email: string) => {
      if (!coolingDown) mutate(email);
    },
    isPending: mutation.isPending,
    isSuccess: mutation.isSuccess,
    error: mutation.error,
    coolingDown,
  };
}
