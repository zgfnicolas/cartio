'use client';

import { Info } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { ScreenHeader } from '@/components/navigation/screen-header';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useFragmentToken } from '@/lib/auth/use-fragment-token';
import { routes } from '@/lib/routes';

import { AuthCard } from './auth-layout';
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
 * `/recuperar-contrasena` (plan #73, decisión 2; diseño `12a` a `12c`): sin token pide el enlace
 * por email; con el token del mail, la contraseña nueva. Un enlace vencido ofrece pedir otro en
 * la misma pantalla.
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
      <section className="flex flex-col items-start gap-4">
        <ScreenHeading focusOnMount>Listo, ya tenés tu contraseña nueva</ScreenHeading>
        <p className="text-ink-muted">
          Cerramos las sesiones abiertas en todos tus dispositivos. Ingresá con tu contraseña nueva.
        </p>
        <Button asChild>
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  if (outcome?.kind === 'sent') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeader
          backHref={routes.login}
          backLabel="Volver al ingreso"
          title="Revisá tu correo"
          focusTitle
        />
        {/* HU-23: el mismo mensaje exista o no la cuenta; lo manda la API. */}
        <Banner tone="success" title={`${outcome.message}.`}>
          Mostramos este mismo mensaje exista o no la cuenta, para proteger tus datos.
        </Banner>
        {/* RN-22: el enlace de recuperación vence a la hora (lo decide la API). */}
        <div className="rounded-md border-2 border-ink bg-paper p-3 text-sm">
          El enlace vence en <strong className="font-semibold">1 h</strong> y sirve una sola vez.
          ¿No llegó? Revisá spam o promociones.
        </div>
        <Button variant="secondary" onClick={() => setOutcome({ kind: 'requesting' })}>
          Mandar de nuevo
        </Button>
        <Link href={routes.login} className={linkClass}>
          Volver a ingresar
        </Link>
      </section>
    );
  }

  const requesting = outcome?.kind === 'requesting' || fragment.status === 'absent';

  if (requesting) {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeader
          backHref={routes.login}
          backLabel="Volver al ingreso"
          title="Recuperar contraseña"
          focusTitle={changed}
        />
        <p className="text-ink-muted">
          Escribí el email de tu cuenta. Si existe, te mandamos un enlace para elegir una contraseña
          nueva.
        </p>
        <AuthCard>
          <ForgotPasswordForm onSent={(message) => setOutcome({ kind: 'sent', message })} />
          <Link href={routes.login} className={linkClass}>
            Volver a ingresar
          </Link>
        </AuthCard>
        <Banner tone="warning" icon={Info} announce={false}>
          Podés pedir el enlace hasta 3 veces por hora.
        </Banner>
      </section>
    );
  }

  // Con el enlace del mail, el formulario; si la API lo rechazó o no sirve, el aviso.
  const showForm = fragment.status === 'valid' && outcome?.kind !== 'expired';

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading focusOnMount={changed}>Contraseña nueva</ScreenHeading>
      {showForm ? (
        <AuthCard>
          <SetPasswordForm
            token={fragment.token}
            endpoint={passwordRecoveryEndpoint}
            submitLabel="Guardar"
            onSuccess={() => setOutcome({ kind: 'done' })}
            onInvalidLink={() => setOutcome({ kind: 'expired' })}
          />
        </AuthCard>
      ) : (
        <>
          {/* RN-22: un solo uso y una hora de vigencia. */}
          <Banner tone="error" title="Este enlace venció o ya se usó." announce={false}>
            Pedí uno nuevo; dura 1 h.
          </Banner>
          <Button className="self-start" onClick={() => setOutcome({ kind: 'requesting' })}>
            Pedir otro enlace
          </Button>
        </>
      )}
    </section>
  );
}
