'use client';

import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useFragmentToken } from '@/lib/auth/use-fragment-token';
import { routes } from '@/lib/routes';

import { ScreenHeading } from './screen-heading';
import { ownerWelcomeEndpoint, SetPasswordForm } from './set-password-form';

type Outcome = 'done' | 'expired';

/**
 * `/definir-contrasena`, el enlace del mail de bienvenida del Dueño (plan #73, Fase 4). Usa
 * `POST /auth/verify-email`: guarda la contraseña y verifica el email en un paso.
 *
 * La API no reenvía la bienvenida. Con un enlace vencido, el camino es el de cualquier Usuario
 * (docs/roles.md): recuperar la contraseña, ingresar y pedir el reenvío de la verificación del
 * email (RN-22), que es lo que le falta para operar su Comercio. Ese reenvío se pide desde
 * `EmailVerificationNotice` y el enlace nuevo abre `/verificar-email` (#72).
 */
export function OwnerWelcome() {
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
        <ScreenHeading focusOnMount>Listo, ya tenés tu contraseña</ScreenHeading>
        <p className="text-ink-muted">
          Ingresá con tu email y la contraseña que acabás de definir para entrar al panel de tu
          comercio.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </section>
    );
  }

  // Sin token, con uno mal formado o con uno que la API rechazó: lo mismo para el Dueño.
  if (outcome === 'expired' || fragment.status !== 'valid') {
    return (
      <section className="flex flex-col gap-4">
        <ScreenHeading focusOnMount={outcome === 'expired'}>
          El enlace de bienvenida no es válido o venció
        </ScreenHeading>
        {/* RN-20, RN-22: el enlace de bienvenida es de un solo uso y vence a las 24 h. */}
        <p className="text-ink-muted">
          El enlace sirve una sola vez y dura 24 horas. Para entrar igual, recuperá tu contraseña
          con el email donde te llegó la bienvenida.
        </p>
        <p className="text-ink-muted">
          Después de ingresar, pedí que te reenviemos el enlace para verificar tu email: lo
          necesitás para operar tu comercio.
        </p>
        <Button asChild className="self-start">
          <Link href={routes.resetPassword}>Recuperar mi contraseña</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4">
      <ScreenHeading>Definí tu contraseña</ScreenHeading>
      <p className="text-ink-muted">
        Tu comercio ya está en Cartio. Elegí una contraseña para entrar al panel del comercio.
      </p>
      <Card>
        <SetPasswordForm
          token={fragment.token}
          endpoint={ownerWelcomeEndpoint}
          submitLabel="Guardar contraseña"
          onSuccess={() => setOutcome('done')}
          onInvalidLink={() => setOutcome('expired')}
        />
      </Card>
    </section>
  );
}
