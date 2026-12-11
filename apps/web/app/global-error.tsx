'use client';

import '@/styles/globals.css';

import { ErrorScreen } from '@/components/error-screen';

// Error del layout raíz (#185): reemplaza a `layout.tsx`, así que arma su propio `<html>` y
// `<body>` e importa los estilos globales. No carga las fuentes de `next/font`: usa las de
// respaldo de globals.css. Igual que `error.tsx`, reintenta con `retry()` y no muestra el `error`.
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="es-AR">
      <body>
        <ErrorScreen onRetry={retry} />
      </body>
    </html>
  );
}
