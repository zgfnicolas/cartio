'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

/**
 * Pantalla de un error de código, para `app/error.tsx` y `app/global-error.tsx` (#185). Sigue el
 * esqueleto de `app/not-found.tsx`. Nunca muestra el mensaje ni el `digest` del error: en
 * producción Next los oculta y en desarrollo los muestra su propio overlay.
 */
export function ErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      {/* React lo lleva al <head>: los componentes de error no pueden exportar `metadata`. */}
      <title>Algo salió mal · Cartio</title>
      <h1 className="font-display text-h1 font-extrabold tracking-tight">Algo salió mal</h1>
      <Card className="flex flex-col gap-4">
        <p>No pudimos mostrar esta página. Probá de nuevo en un momento.</p>
        <Button className="self-start" onClick={onRetry}>
          Reintentar
        </Button>
      </Card>
    </main>
  );
}
