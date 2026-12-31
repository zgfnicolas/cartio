'use client';

import type { MouseEvent } from 'react';

/** Destino del salto cuando no hay JavaScript: el contenedor de la pantalla. */
export const CONTENT_ID = 'contenido';

/**
 * "Saltar al contenido" (WCAG 2.4.1): es el primer Tab de la app y solo se ve con foco. Cada
 * pantalla arma su propio `main`, así que se busca al usarlo.
 */
export function SkipLink() {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    const target = document.querySelector('main') ?? document.getElementById(CONTENT_ID);
    if (!target) return;
    event.preventDefault();
    target.setAttribute('tabindex', '-1');
    target.focus();
  };

  return (
    <a
      href={`#${CONTENT_ID}`}
      onClick={handleClick}
      className="no-print sr-only font-sans text-sm font-bold text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-70 focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-md focus:border-2 focus:border-ink focus:bg-paper focus:px-4 focus:shadow-md"
    >
      Saltar al contenido
    </a>
  );
}
