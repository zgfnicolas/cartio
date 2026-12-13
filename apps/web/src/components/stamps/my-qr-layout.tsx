import type { ReactNode } from 'react';

import { FlowHeader } from '@/components/navigation/flow-header';
import { Skeleton } from '@/components/ui/skeleton';
import { routes } from '@/lib/routes';

import { AddStampMethodNav } from './add-stamp-method-nav';

/**
 * Encabezado "✕ Sumar sello" (solo en el celular) y, debajo, la columna de la pantalla con el
 * selector "Escanear | Mi QR". La barra va a todo el ancho, fuera de la columna, como en
 * `05b-mi-qr-mobile`. Desde `md` (`05-sello-desktop`) la columna mide 480 px, sin margen a los
 * costados, con 40 px arriba y 64 px abajo.
 */
export function MyQrLayout({
  showMethodNav = true,
  children,
}: {
  showMethodNav?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <FlowHeader title="Sumar sello" closeHref={routes.home} />
      <div className="mx-auto flex w-full max-w-120 flex-1 flex-col gap-6 px-4 pt-5 pb-7 md:px-0 md:pt-10 md:pb-16">
        {showMethodNav && <AddStampMethodNav current="myQr" />}
        {children}
      </div>
    </div>
  );
}

export function MyQrSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col items-center gap-4">
      <span className="sr-only">Cargando tu QR…</span>
      <Skeleton className="h-8 w-56" />
      <Skeleton className="aspect-square w-full max-w-72 rounded-md" />
      <Skeleton className="h-4 w-48" />
    </div>
  );
}
