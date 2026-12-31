'use client';

import { Mail } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { useResendVerification } from '@/lib/auth/use-resend-verification';
import { useSession } from '@/lib/auth/session-provider';
import { routes } from '@/lib/routes';

import { AuthCard, AuthTabs } from './auth-layout';
import { FormAlert } from './form-alert';
import { RegisterForm } from './register-form';
import { ScreenHeading } from './screen-heading';

/** Lo que pasó en esta pantalla después de la primera vista del formulario. */
type Outcome = { kind: 'editing' } | { kind: 'sent'; email: string };

/**
 * "Revisá tu email" (#434, RN-22): el enlace del mail es donde se elige la contraseña. Deja pedir
 * otro enlace sin ingresar (el reenvío es público) y volver si el email estaba mal escrito.
 */
function SentView({ email, onBack }: { email: string; onBack: () => void }) {
  const resend = useResendVerification();

  return (
    <section className="flex flex-col items-start gap-4">
      <div
        aria-hidden="true"
        className="flex size-18 items-center justify-center rounded-full border-2 border-ink bg-blue-soft"
      >
        <Mail className="size-8 text-ink" />
      </div>
      <ScreenHeading focusOnMount>Revisá tu email</ScreenHeading>
      {/* HU-01: el mismo texto para un email nuevo o ya registrado. */}
      <p>
        Te mandamos un enlace a <strong className="break-all">{email}</strong> para crear tu
        contraseña. {/* RN-22: el enlace vence a las 24 h (lo decide la API). */}
        El enlace vence en 24 horas.
      </p>
      <Banner tone="info" announce={false} className="w-full">
        Si no lo ves en unos minutos, revisá la carpeta de spam o correo no deseado.
      </Banner>
      {/* Región viva montada desde el principio: el lector anuncia la confirmación del reenvío. */}
      <p role="status" className="text-sm text-ink-muted empty:sr-only">
        {resend.isSuccess ? `Si el email es correcto, te mandamos un enlace nuevo a ${email}.` : ''}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {/* `aria-disabled` y no `disabled`: el botón no pierde el foco al trabarse. */}
        <Button
          loading={resend.isPending}
          aria-disabled={resend.coolingDown || undefined}
          onClick={() => resend.resend(email)}
        >
          Reenviar el enlace
        </Button>
        <Button variant="secondary" onClick={onBack}>
          ¿Te equivocaste de email? Volver
        </Button>
      </div>
      <FormAlert error={resend.error} />
      <p className="text-xs text-ink-muted">Podés pedirlo hasta 3 veces por hora.</p>
    </section>
  );
}

/**
 * `/registrarse` (plan #72, decisiones 5, 6 y 9): el formulario y, después del `202`, "Revisá tu
 * email" sin navegar. Con una sesión abierta vuelve al inicio, para no crear un segundo Usuario.
 * Diseño: `01b-registro-mobile` y `01c-verificar-mobile`.
 */
export function RegisterScreen() {
  const { status } = useSession();
  const router = useRouter();
  // `null`: la primera vista del formulario, la única en la que el título no toma el foco.
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (status === 'authenticated') router.replace(routes.home);
  }, [status, router]);

  if (outcome?.kind === 'sent') {
    // Cada vista con su `key`: así el título se vuelve a montar y toma el foco en cada cambio.
    return (
      <SentView key="sent" email={outcome.email} onBack={() => setOutcome({ kind: 'editing' })} />
    );
  }

  return (
    <section key="form" className="flex flex-col gap-6">
      {/* El tablero no lleva título en el registro: queda para lectores de pantalla, y al volver de "Usar otro email" recibe el foco. */}
      <div className="sr-only">
        <ScreenHeading focusOnMount={outcome !== null}>Crear cuenta</ScreenHeading>
        <p>Creá tu usuario para sumar sellos y dejar reseñas.</p>
      </div>
      <AuthCard>
        <AuthTabs current="register" />
        <RegisterForm onRegistered={(email) => setOutcome({ kind: 'sent', email })} />
      </AuthCard>
    </section>
  );
}
