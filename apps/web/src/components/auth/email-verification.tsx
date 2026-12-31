'use client';

import { resendVerificationRequestSchema } from '@cartio/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';

import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { useFragmentToken } from '@/lib/auth/use-fragment-token';
import { useResendVerification } from '@/lib/auth/use-resend-verification';
import { routes } from '@/lib/routes';

import { AuthCard } from './auth-layout';
import { FormAlert } from './form-alert';
import { ScreenHeading } from './screen-heading';
import { emailVerificationEndpoint, SetPasswordForm } from './set-password-form';

/** `ready`: la cuenta quedó lista y la sesión abierta. `ready-no-session`: lista, pero falló el login. */
type Outcome = 'ready' | 'ready-no-session' | 'expired';

/**
 * Pide otro enlace cuando el anterior venció o ya se usó. El reenvío es público y por email
 * (RN-22, #434); la respuesta es la misma exista o no la cuenta, y el texto tampoco lo revela.
 */
function ExpiredLink() {
  const resend = useResendVerification();
  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = resendVerificationRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setFieldError('Ingresá un email válido, como nombre@ejemplo.com');
      return;
    }
    setFieldError(undefined);
    resend.resend(parsed.data.email);
  }

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading focusOnMount>Este enlace venció o ya se usó</ScreenHeading>
      {/* RN-22: el enlace de verificación es de un solo uso y vence a las 24 h. */}
      <p className="text-ink-muted">
        Cada enlace sirve una sola vez y dura 24 horas. Escribí tu email y, si hace falta, te
        mandamos uno nuevo.
      </p>
      <form
        noValidate
        aria-label="Pedir otro enlace"
        onSubmit={submit}
        className="flex flex-col gap-4"
      >
        <FormAlert error={resend.error} />
        <Field error={fieldError}>
          <FieldLabel>Email</FieldLabel>
          <Input
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <FieldError />
        </Field>
        {/* Región viva montada desde el principio: el lector anuncia la confirmación. */}
        <p role="status" className="text-sm text-ink-muted empty:sr-only">
          {resend.isSuccess ? 'Si el email es correcto, te mandamos un enlace nuevo.' : ''}
        </p>
        {/* `aria-disabled` y no `disabled`: el botón no pierde el foco al trabarse. */}
        <Button
          type="submit"
          loading={resend.isPending}
          aria-disabled={resend.coolingDown || undefined}
          className="self-start"
        >
          Mandar un enlace nuevo
        </Button>
      </form>
      <p className="text-sm text-ink-muted">
        ¿Ya elegiste tu contraseña?{' '}
        <Link href={routes.login} className="font-semibold text-blue underline underline-offset-4">
          Ingresá
        </Link>
      </p>
    </section>
  );
}

/**
 * `/verificar-email`, el enlace del mail de registro (HU-01, RN-22, #434). Es donde la persona
 * elige su contraseña: `POST /auth/verify-email` la guarda, verifica el email y devuelve el email.
 * Con él y la contraseña recién elegida el navegador inicia sesión por el camino normal
 * (`session.login`, ADR 0004 y 0014), así que quien se registra queda adentro sin otro paso.
 */
export function EmailVerification() {
  const fragment = useFragmentToken();
  const { login } = useSession();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  async function openSession(email: string | undefined, password: string) {
    if (!email) {
      setOutcome('ready-no-session');
      return;
    }
    try {
      await login({ email, password });
      setOutcome('ready');
    } catch {
      // La cuenta ya quedó creada: si el ingreso falla, se ingresa a mano.
      setOutcome('ready-no-session');
    }
  }

  if (fragment.status === 'reading') {
    return (
      <div aria-busy="true" className="flex flex-col gap-4">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-9 w-2/3" />
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  if (outcome === 'ready') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Tu cuenta está lista</ScreenHeading>
        <p className="text-ink-muted">
          Verificamos tu email y ya ingresaste. Podés ver los menús y sumar sellos en los comercios.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.merchants}>Ir a los comercios</Link>
        </Button>
      </section>
    );
  }

  if (outcome === 'ready-no-session') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Tu cuenta está lista</ScreenHeading>
        <p className="text-ink-muted">Ingresá con tu email y la contraseña que elegiste.</p>
        <Button asChild className="self-start">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  // Sin token, con uno mal formado o con uno que la API rechazó: el mismo camino.
  if (outcome === 'expired' || fragment.status !== 'valid') return <ExpiredLink />;

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading>Creá tu contraseña</ScreenHeading>
      <p className="text-ink-muted">Es la que vas a usar para ingresar a Cartio.</p>
      <AuthCard>
        <SetPasswordForm
          token={fragment.token}
          endpoint={emailVerificationEndpoint}
          submitLabel="Crear mi cuenta"
          sessionNotice={false}
          onSuccess={({ email, password }) => void openSession(email, password)}
          onInvalidLink={() => setOutcome('expired')}
        />
      </AuthCard>
    </section>
  );
}
