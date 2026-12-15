'use client';

import { useSyncExternalStore } from 'react';

/**
 * Si la media query se cumple ahora, y se actualiza cuando cambia. En el servidor (y donde no hay
 * `matchMedia`) devuelve `false`: el primer render es el del celular, que se diseña primero.
 */
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window.matchMedia !== 'function') return () => undefined;
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => typeof window.matchMedia === 'function' && window.matchMedia(query).matches,
    () => false,
  );
}
