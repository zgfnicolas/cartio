'use client';

import { Mail } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { useSession } from '@/lib/auth/session-provider';
import { routes } from '@/lib/routes';

import { AuthCard, AuthFooter, AuthTabs } from './auth-layout';
import { RegisterForm } from './register-form';
import { ScreenHeading } from './screen-heading';

/** Lo que pasó en esta pantalla después de la primera vista del formulario. */
type Outcome = { kind: 'editing' } | { kind: 'sent'; email: string };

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
      <section key="sent" className="flex flex-col items-start gap-4">
        <div
          aria-hidden="true"
          className="flex size-18 items-center justify-center rounded-full border-2 border-ink bg-blue-soft"
        >
          <Mail className="size-8 text-ink" />
        </div>
        <ScreenHeading focusOnMount>Revisá tu email</ScreenHeading>
        {/* HU-01: el mismo texto para un email nuevo o ya registrado. */}
        <p>
          Te mandamos un mensaje a <strong className="break-all">{outcome.email}</strong> para
          seguir. {/* RN-22: el enlace de verificación vence a las 24 h (lo decide la API). */}
          El enlace vence en 24 horas.
        </p>
        <Banner tone="info" announce={false} className="w-full">
          Si no lo ves en unos minutos, revisá la carpeta de spam o correo no deseado. Hasta
          verificar podés ver menús, pero no sumar sellos.
        </Banner>
        {/* Decisión 6: el reenvío necesita sesión, y sin verificar se puede ingresar. */}
        <p className="text-sm text-ink-muted">
          Si no te llega o se vence, ingresá y pedí otro desde el aviso de verificación.
        </p>
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={routes.login}>Ingresar</Link>
          </Button>
          <Button variant="secondary" onClick={() => setOutcome({ kind: 'editing' })}>
            Usar otro email
          </Button>
        </div>
      </section>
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
      <AuthFooter showMerchantOnboardingLink />
    </section>
  );
}
