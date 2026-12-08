'use client';

import { registerResponseSchema } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';

import { FormAlert } from './form-alert';

/** Cuánto queda trabado el botón después de un reenvío. El cupo real lo pone la API (RN-22). */
export const resendCooldownMs = 60_000;

/**
 * Aviso de "verificá tu email" (plan #72, decisión 8): con sesión y el email sin verificar,
 * explica qué falta (RN-22) y deja pedir otro enlace (`POST /auth/resend-verification`). Solo para
 * el rol `customer`, el único al que la API le reenvía. Hoy vive en `UserNav`; la navegación de
 * specs siguientes lo puede mover.
 */
export function EmailVerificationNotice() {
  const { status } = useSession();
  const user = useCurrentUser();
  const client = useSessionApiClient();
  const [coolingDown, setCoolingDown] = useState(false);
  const mutation = useMutation({
    mutationFn: () =>
      client.post('/auth/resend-verification', { auth: true, response: registerResponseSchema }),
    onSuccess: () => setCoolingDown(true),
  });

  useEffect(() => {
    if (!coolingDown) return;
    const timer = setTimeout(() => setCoolingDown(false), resendCooldownMs);
    return () => clearTimeout(timer);
  }, [coolingDown]);

  const profile = user.data;
  if (status !== 'authenticated' || profile?.emailVerified !== false) return null;
  if (profile.role !== 'customer') return null;

  return (
    <Card asChild className="gap-3">
      <section aria-label="Verificación del email">
        {/* Lo que RN-22 pide verificar; denunciar también, pero no hace falta nombrarlo acá. */}
        <p className="font-sans font-semibold">
          Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente.
        </p>
        {/*
          Región viva montada desde el principio, así el lector anuncia la confirmación. Vacía queda
          `sr-only` y no `hidden`: sin `display: none` sigue en el árbol de accesibilidad.
        */}
        <p role="status" className="text-sm text-ink-muted empty:sr-only">
          {mutation.isSuccess
            ? `Te mandamos un enlace nuevo a ${profile.email}. Revisá también el spam.`
            : ''}
        </p>
        <FormAlert error={mutation.error} />
        {/*
          `aria-disabled` y no `disabled`: el botón no pierde el foco al trabarse después del envío.
        */}
        <Button
          variant="secondary"
          className="self-start"
          loading={mutation.isPending}
          aria-disabled={coolingDown || undefined}
          onClick={() => {
            if (!coolingDown) mutation.mutate();
          }}
        >
          Reenviar el enlace
        </Button>
      </section>
    </Card>
  );
}
