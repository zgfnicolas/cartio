'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-provider';
import { routes } from '@/lib/routes';

import { RegisterForm } from './register-form';
import { ScreenHeading } from './screen-heading';

/** Lo que pasó en esta pantalla después de la primera vista del formulario. */
type Outcome = { kind: 'editing' } | { kind: 'sent'; email: string };

const linkClass = 'font-sans text-sm font-semibold text-blue underline underline-offset-4';

/**
 * `/registrarse` (plan #72, decisiones 5, 6 y 9): el formulario y, después del `202`, "Revisá tu
 * email" sin navegar. Con una sesión abierta vuelve al inicio, para no crear un segundo Usuario.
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
      <section key="sent" className="flex flex-col gap-4">
        <ScreenHeading focusOnMount>Revisá tu email</ScreenHeading>
        <Card>
          {/* HU-01: el mismo texto para un email nuevo o ya registrado. */}
          <p>
            Te mandamos un mensaje a <strong className="break-all">{outcome.email}</strong> para
            seguir.
          </p>
          {/* RN-22: el enlace de verificación vence a las 24 h (lo decide la API). */}
          <p className="text-sm text-ink-muted">
            El enlace vence en 24 horas. Si no lo ves en unos minutos, revisá la carpeta de spam o
            correo no deseado.
          </p>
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
        </Card>
      </section>
    );
  }

  return (
    <section key="form" className="flex flex-col gap-4">
      {/* Al volver de "Usar otro email" el foco va al título, como en cualquier cambio sin navegar. */}
      <ScreenHeading focusOnMount={outcome !== null}>Registrate</ScreenHeading>
      <p className="text-ink-muted">Creá tu usuario para sumar sellos y dejar reseñas.</p>
      <Card>
        <RegisterForm onRegistered={(email) => setOutcome({ kind: 'sent', email })} />
        <p className="font-sans text-sm">
          ¿Ya te registraste?{' '}
          <Link href={routes.login} className={linkClass}>
            Ingresá
          </Link>
        </p>
      </Card>
    </section>
  );
}
