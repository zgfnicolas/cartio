// Basado en el Skeleton `new-york` de shadcn/ui, con el tono `sunken` de docs/design.md.
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

/**
 * Bloque decorativo que ocupa el lugar de lo que se está cargando. Pasale el radio del elemento
 * que reemplaza (`rounded-full` para un logo) y el tamaño con `className`.
 *
 * Es `aria-hidden`: quien lo usa pone `aria-busy="true"` en el contenedor y, dentro, un texto
 * "Cargando…" visualmente oculto (`sr-only`) para los lectores de pantalla.
 */
export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden="true"
      className={cn('rounded-md bg-sunken motion-safe:animate-pulse', className)}
      {...props}
    />
  );
}
