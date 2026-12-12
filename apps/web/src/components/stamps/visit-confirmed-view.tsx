'use client';

import { CircleCheck } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { routes } from '@/lib/routes';
import type { CustomerVisitHistoryItem } from '@/lib/stamps/use-visit-history';

export type VisitConfirmedViewProps = {
  /** La visita que la API devolvió después de que la caja la confirmó. */
  visit: CustomerVisitHistoryItem;
};

/**
 * Éxito de `/mi-qr`: la caja confirmó la visita y la API ya la devuelve.
 *
 * Es una vista mínima y provisoria. El tablero es `05d-exito-mobile` (el cartón del comercio con el
 * contador "6/8" y el sello nuevo), que arma #208 junto con el escaneo; cuando entre, este archivo
 * se reemplaza por esa pantalla en un solo lugar (`customer-qr-flow.tsx`). El cliente no suma nada
 * acá: el sello ya lo sumó el servidor al validar la visita (RN-01). La anuncia la región `status`
 * de `CustomerQrFlow`.
 */
export function VisitConfirmedView({ visit }: VisitConfirmedViewProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4.5 text-center">
      <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
        <CircleCheck aria-hidden="true" className="size-5" />
        Visita confirmada
      </p>
      <h1 className="font-display text-h1 font-extrabold tracking-tight md:text-display">
        Sumaste un sello
      </h1>
      <p className="text-base text-ink">
        Tu visita en <strong className="font-semibold">{visit.merchant.name}</strong> ya cuenta.
        Mirá tu cartón para ver cuánto te falta.
      </p>
      <Button asChild className="w-full">
        <Link href={routes.stamps}>Seguir</Link>
      </Button>
    </div>
  );
}
