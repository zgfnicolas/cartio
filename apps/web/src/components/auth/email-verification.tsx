'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFragmentToken } from '@/lib/auth/use-fragment-token';
import { routes } from '@/lib/routes';

import { AuthCard } from './auth-layout';
import { ScreenHeading } from './screen-heading';
import { emailVerificationEndpoint, SetPasswordForm } from './set-password-form';

type Outcome = 'done' | 'expired';

/**
 * `/verificar-email`, el enlace del mail de registro (plan #72, decisión 7). Por RN-22 y HU-01, al
 * verificar se elige la contraseña: `POST /auth/verify-email` la guarda, verifica el email y
 * cierra todas las sesiones.
 *
 * Con un enlace vencido no hay reenvío acá: la API solo reenvía con sesión, y sin verificar se
 * puede ingresar (decisión 6). El camino es ingresar y pedirlo desde el aviso de verificación.
 */
export function EmailVerification() {
  const fragment = useFragmentToken();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  if (fragment.status === 'reading') {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (outcome === 'done') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Listo, tu email está verificado</ScreenHeading>
        <p className="text-ink-muted">
          Cerramos las sesiones abiertas en todos tus dispositivos. Ingresá con la contraseña que
          acabás de elegir.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  // Sin token, con uno mal formado o con uno que la API rechazó: el mismo camino.
  if (outcome === 'expired' || fragment.status !== 'valid') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount={outcome === 'expired'}>
          El enlace de verificación no es válido o venció
        </ScreenHeading>
        {/* RN-22: el enlace de verificación es de un solo uso y vence a las 24 h. */}
        <p className="text-ink-muted">
          Cada enlace sirve una sola vez y dura 24 horas. Ingresá con tu email y tu contraseña, y
          pedí otro desde el aviso de verificación.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading>Verificá tu email</ScreenHeading>
      <p className="text-ink-muted">
        Elegí tu contraseña para terminar. Puede ser la misma que usaste al registrarte.
      </p>
      <AuthCard>
        <SetPasswordForm
          token={fragment.token}
          endpoint={emailVerificationEndpoint}
          submitLabel="Verificar mi email"
          onSuccess={() => setOutcome('done')}
          onInvalidLink={() => setOutcome('expired')}
        />
      </AuthCard>
    </section>
  );
}
