'use client';

import Link from 'next/link';

import { ScreenHeading } from '@/components/auth/screen-heading';
import { Button } from '@/components/ui/button';
import { routes } from '@/lib/routes';

/**
 * Estado final de la baja (plan #74, decisión 11). Ya no hay sesión ni nada que mostrar del perfil:
 * el título recibe el foco para que el lector anuncie qué pasó.
 */
export function DeactivationDone() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <ScreenHeading focusOnMount>Te diste de baja</ScreenHeading>
      <p className="text-ink-muted">
        Cerramos tu sesión y tu cuenta quedó dada de baja. Gracias por haber usado Cartio.
      </p>
      <Button asChild className="self-start">
        <Link href={routes.home}>Ir al inicio</Link>
      </Button>
    </main>
  );
}
