'use client';

import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

let registered = false;

/**
 * Registra `ScrollTrigger` una sola vez en el navegador. En SSR o jsdom sin `matchMedia`, devuelve
 * `false` para que los componentes mantengan el estado estático visible sin errores.
 */
export function ensureGsapScrollTrigger(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  if (!registered) {
    gsap.registerPlugin(ScrollTrigger);
    registered = true;
  }
  return true;
}

export { gsap, ScrollTrigger };
