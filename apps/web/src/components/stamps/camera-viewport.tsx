import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

// Visor de `05-sello-mobile` (docs/screens.md › HU-07): rectángulo `ink` de 300 px de alto, radio
// `radius-lg` y borde de 3 px, con un marco cuadrado de 180 px (borde de 4 px `cream` y anillo
// `ink`). Vive aparte del lector para que el paso previo de permisos lo muestre apagado sin
// cargar zxing-wasm, que se baja solo al abrir la cámara (ADR 0013).

export type CameraViewportProps = {
  /** Lo que va en el visor: el video, o la acción que lo enciende. */
  children?: ReactNode;
  /** El marco de apuntado. Apagado el visor no lo lleva: ahí va el botón. */
  frame?: boolean;
  frameClassName?: string;
  className?: string;
};

export function CameraViewport({
  children,
  frame = true,
  frameClassName,
  className,
}: CameraViewportProps) {
  return (
    <div
      data-slot="camera-viewport"
      className={cn(
        'relative flex h-75 w-full items-center justify-center overflow-hidden rounded-lg border-3 border-ink bg-ink',
        className,
      )}
    >
      {children}
      {frame && (
        <div
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute top-1/2 left-1/2 size-45 -translate-x-1/2 -translate-y-1/2 rounded-md border-4 border-cream ring-2 ring-ink',
            frameClassName,
          )}
        />
      )}
    </div>
  );
}
