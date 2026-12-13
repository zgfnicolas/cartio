'use client';

import Link from 'next/link';
import { useEffect, type MouseEvent } from 'react';

import { SegmentedNav, SegmentedNavLink } from '@/components/ui/segmented-control';
import { routes } from '@/lib/routes';

const methods = [
  { id: 'scan', label: 'Escanear', href: routes.scan },
  { id: 'myQr', label: 'Mi QR', href: routes.myQr },
] as const;

export type AddStampMethod = (typeof methods)[number]['id'];

// Sobrevive al cambio de ruta: la pantalla nueva sabe que se llegó por el selector y lleva el foco
// a su título. Entrando por la URL o por otro enlace, el foco no se mueve.
let focusHeadingOnMount = false;

function handleClick(event: MouseEvent) {
  // Abrir en otra pestaña no cambia la pantalla actual.
  const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
  if (!opensElsewhere) focusHeadingOnMount = true;
}

/** Selector "Escanear | Mi QR" del flujo "Sumar sello" (#220). */
export function AddStampMethodNav({ current }: { current: AddStampMethod }) {
  useEffect(() => {
    if (!focusHeadingOnMount) return;
    // La marca vale para este montaje: si queda prendida, movería el foco en una visita posterior.
    focusHeadingOnMount = false;
    const heading = document.querySelector('h1');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }, []);

  return (
    <SegmentedNav aria-label="Método para sumar el sello">
      {methods.map((method) => (
        <SegmentedNavLink key={method.id} asChild current={method.id === current}>
          <Link href={method.href} {...(method.id === current ? {} : { onClick: handleClick })}>
            {method.label}
          </Link>
        </SegmentedNavLink>
      ))}
    </SegmentedNav>
  );
}
