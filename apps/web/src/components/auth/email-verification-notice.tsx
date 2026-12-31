'use client';

import { Mail } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Banner } from '@/components/ui/banner';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useResendVerification } from '@/lib/auth/use-resend-verification';

import { FormAlert } from './form-alert';

/**
 * Aviso de "verificá tu email" (plan #72, decisión 8): con sesión y el email sin verificar,
 * explica qué falta (RN-22) y deja pedir otro enlace (`POST /auth/resend-verification`). Solo para
 * el rol `customer`, el único al que la API le reenvía. Lo muestra el `AppShell` debajo del
 * encabezado (#186), y Mi QR y Escanear lo repiten en el centro de su pantalla.
 */
export function EmailVerificationNotice() {
  const { status } = useSession();
  const user = useCurrentUser();
  const resend = useResendVerification();

  const profile = user.data;
  if (status !== 'authenticated' || profile?.emailVerified !== false) return null;
  if (profile.role !== 'customer') return null;

  return (
    <section aria-label="Verificación del email" className="flex flex-col gap-3">
      <Banner tone="warning" icon={Mail} announce={false}>
        <div className="flex flex-col items-start gap-3">
          {/* Lo que RN-22 pide verificar; denunciar también, pero no hace falta nombrarlo acá. */}
          <p className="font-semibold">
            Verificá tu email para sumar sellos, canjear, dejar reseñas y usar el asistente.
          </p>
          {/*
            Región viva montada desde el principio, así el lector anuncia la confirmación. Vacía
            queda `sr-only` y no `hidden`: sin `display: none` sigue en el árbol de accesibilidad.
          */}
          <p role="status" className="text-sm text-ink-muted empty:sr-only">
            {resend.isSuccess
              ? `Te mandamos un enlace nuevo a ${profile.email}. Revisá también el spam.`
              : ''}
          </p>
          {/*
            `aria-disabled` y no `disabled`: el botón no pierde el foco al trabarse después del envío.
          */}
          <Button
            variant="secondary"
            loading={resend.isPending}
            aria-disabled={resend.coolingDown || undefined}
            onClick={() => resend.resend(profile.email)}
          >
            Reenviar el enlace
          </Button>
          <p className="text-xs text-ink-muted">Podés pedirlo hasta 3 veces por hora.</p>
        </div>
      </Banner>
      <FormAlert error={resend.error} />
    </section>
  );
}
