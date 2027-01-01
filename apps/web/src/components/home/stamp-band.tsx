'use client';

import { useEffect, useRef, useState } from 'react';

import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { SectionBand } from '@/components/ui/section-band';
import { Skeleton } from '@/components/ui/skeleton';
import { observeNear } from '@/lib/observe-near';
import { useLazyComponent } from '@/lib/use-lazy-component';

const loadStampCardDemo = () => import('./stamp-card-demo').then((module) => module.StampCardDemo);

/** Mismo tamaño que el cartón, para que nada salte al llegar (#448). */
function StampCardPlaceholder() {
  return (
    // Sin `aria-busy`: hasta acercarse no se está cargando nada.
    <div
      aria-hidden="true"
      className="flex flex-col gap-4 rounded-lg border-3 border-cream bg-cream p-5"
    >
      <Skeleton className="h-13 w-full" />
      <div className="grid grid-cols-5 gap-2.5">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="aspect-square" />
        ))}
      </div>
      {/* Mismos anchos que la insignia y el botón, para que bajen de línea igual que ellos. */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-11 w-56" />
      </div>
    </div>
  );
}

/**
 * Banda oscura editorial (`ink`) con el simulador táctil "Estampá tu cartón", claramente rotulado
 * como ejemplo.
 */
export function StampBand() {
  const slotRef = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // Si la descarga falla queda el espacio reservado: es un ejemplo, no hace falta avisar.
  const { Component: StampCardDemo } = useLazyComponent(loadStampCardDemo, near);

  useEffect(() => {
    if (!slotRef.current) return;
    return observeNear(slotRef.current, '300px', () => setNear(true));
  }, []);

  return (
    <SectionBand tone="ink" className="border-b-2 border-ink">
      <div className="grid grid-cols-1">
        <ScrollReveal className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-center lg:gap-10">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-cream sm:text-4xl">
              Juntá sellos en cada visita
            </h2>
            <p className="max-w-[52ch] text-sm text-cream/85 sm:text-base">
              Escaneás el QR al pagar y el cartón se llena solo. Probá cómo se siente sumar tu
              próxima recompensa.
            </p>
          </div>

          <div ref={slotRef} data-testid="stamp-card-slot">
            {StampCardDemo ? <StampCardDemo /> : <StampCardPlaceholder />}
          </div>
        </ScrollReveal>
      </div>
    </SectionBand>
  );
}
