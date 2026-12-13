'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type VisitConfirmedViewProps = {
  /** La línea bajo el título: cuándo vence el sello (escaneo) o en qué comercio fue (Mi QR). */
  detail: ReactNode;
  /** A dónde lleva "Seguir". */
  continueHref: string;
  /** Una acción secundaria antes de "Seguir" ("Escribir una reseña"). */
  action?: ReactNode;
  /** El margen de la pantalla, si quien la usa no lo pone. */
  className?: string;
};

/**
 * `05d-exito-mobile` sin el cartón (decisión 7 de #208): sin tarjeta y alineado a la izquierda. La
 * usan los dos caminos que suman un sello: escanear el QR del comercio (`/escanear`) y mostrar el
 * QR propio (`/mi-qr`). No suma nada: el sello ya lo sumó el servidor al validar la visita (RN-01).
 */
export function VisitConfirmedView({
  detail,
  continueHref,
  action,
  className,
}: VisitConfirmedViewProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // El resultado llega sin navegar: el foco va al título para que el lector diga dónde quedó.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div data-slot="visit-success" className={cn('flex flex-1 flex-col gap-3 text-ink', className)}>
      <p className="inline-flex items-center gap-1.5 font-sans text-sm font-semibold text-success">
        <Check aria-hidden="true" className="size-5" />
        Visita confirmada
      </p>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="font-display text-display font-extrabold tracking-tight text-balance"
      >
        Sumaste un sello
      </h1>
      <p className="font-sans text-sm text-ink-muted">{detail}</p>
      {action}
      <Button asChild className="mt-auto">
        <Link href={continueHref}>Seguir</Link>
      </Button>
    </div>
  );
}
