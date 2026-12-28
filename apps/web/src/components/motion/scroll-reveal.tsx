'use client';

import { useEffect, useRef, type ReactNode } from 'react';

import { ensureGsapScrollTrigger, gsap } from './gsap-client';

export type ScrollRevealProps = {
  children: ReactNode;
  className?: string;
  /** Desplazamiento vertical inicial en px cuando el usuario permite movimiento. */
  offsetY?: number;
  /** Demora en segundos para escalonar elementos hermanos. */
  delay?: number;
};

/**
 * Entrada editorial al hacer scroll con `GSAP` + `ScrollTrigger`.
 * El contenido nunca nace oculto en `opacity: 0` en CSS/SSR: solo anima bajo
 * `prefers-reduced-motion: no-preference` y siempre finaliza en su estado visible.
 */
export function ScrollReveal({ children, className, offsetY = 20, delay = 0 }: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element || !ensureGsapScrollTrigger()) return;

    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      // Mantiene opacity: 1 en todo momento para que ninguna sección quede fantasma al saltar
      // por ancla, imprimir o desplazarse rápido; solo anima el desplazamiento vertical (compositor).
      gsap.fromTo(
        element,
        { y: offsetY },
        {
          y: 0,
          duration: 0.45,
          delay,
          ease: 'power3.out',
          clearProps: 'transform',
          scrollTrigger: {
            trigger: element,
            start: 'top 95%',
            once: true,
          },
        },
      );
    });

    return () => mm.revert();
  }, [offsetY, delay]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
