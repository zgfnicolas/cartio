'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useFragmentToken } from '@/lib/auth/use-fragment-token';
import { routes } from '@/lib/routes';

import { ForgotPasswordForm } from './forgot-password-form';
import { ScreenHeading } from './screen-heading';
import { passwordRecoveryEndpoint, SetPasswordForm } from './set-password-form';

/** Lo que pasó en esta pantalla; antes de que pase algo, manda el enlace con que se llegó. */
type Outcome =
  | { kind: 'requesting' }
  | { kind: 'sent'; message: string }
  | { kind: 'expired' }
  | { kind: 'done' };

const linkClass = 'font-sans text-sm font-semibold text-blue underline underline-offset-4';

/**
 * `/recuperar-contrasena` (plan #73, decisión 2): sin token pide el enlace por email; con el
 * token del mail, la contraseña nueva. Un enlace vencido ofrece pedir otro en la misma pantalla.
 */
export function PasswordRecovery() {
  const fragment = useFragmentToken();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Un cambio de estado sin navegar lleva el foco al título nuevo; la primera vista, no.
  const changed = outcome !== null;

  if (fragment.status === 'reading') {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (outcome?.kind === 'done') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Listo, ya tenés tu contraseña nueva</ScreenHeading>
        <p className="text-ink-muted">
          Cerramos las sesiones abiertas en todos tus dispositivos. Ingresá con tu contraseña nueva.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  if (outcome?.kind === 'sent') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Revisá tu email</ScreenHeading>
        <Card>
          <p>{outcome.message}.</p>
          {/* RN-22: el enlace de recuperación vence a la hora (lo decide la API). */}
          <p className="text-sm text-ink-muted">
            El enlace vence en una hora. Si no lo ves en unos minutos, revisá la carpeta de spam.
          </p>
          <Link href={routes.login} className={linkClass}>
            Volver a ingresar
          </Link>
        </Card>
      </section>
    );
  }

  const requesting = outcome?.kind === 'requesting' || fragment.status === 'absent';

  if (requesting) {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount={changed}>Recuperá tu contraseña</ScreenHeading>
        <p className="text-ink-muted">
          Escribí el email con el que te registraste y te mandamos un enlace para que definas una
          nueva.
        </p>
        <Card>
          <ForgotPasswordForm onSent={(message) => setOutcome({ kind: 'sent', message })} />
          <Link href={routes.login} className={linkClass}>
            Volver a ingresar
          </Link>
        </Card>
      </section>
    );
  }

  if (outcome?.kind === 'expired' || fragment.status === 'invalid') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount={changed}>El enlace no es válido o venció</ScreenHeading>
        {/* RN-22: un solo uso y una hora de vigencia. */}
        <p className="text-ink-muted">
          Cada enlace sirve una sola vez y dura una hora. Pedí otro y usalo apenas te llegue.
        </p>
        <Button className="self-start" onClick={() => setOutcome({ kind: 'requesting' })}>
          Pedir otro enlace
        </Button>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading>Definí tu contraseña nueva</ScreenHeading>
      <p className="text-ink-muted">
        Al guardarla cerramos las sesiones abiertas en todos tus dispositivos.
      </p>
      <Card>
        <SetPasswordForm
          token={fragment.token}
          endpoint={passwordRecoveryEndpoint}
          submitLabel="Guardar contraseña"
          onSuccess={() => setOutcome({ kind: 'done' })}
          onInvalidLink={() => setOutcome({ kind: 'expired' })}
        />
      </Card>
    </section>
  );
}
