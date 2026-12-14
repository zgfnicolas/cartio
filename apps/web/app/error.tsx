'use client';

import { ErrorScreen } from '@/components/error-screen';

// Error de código en una página (#185). Sin este archivo, Next muestra su "Application error", en
// inglés y con estilos en línea que la CSP de producción bloquea (src/lib/security-headers.ts).
// Los errores del layout raíz los toma `global-error.tsx`.
//
// "Reintentar" usa `retry()` y no `reset()`: vuelve a pedir los Server Components antes de
// renderizar de nuevo, como recomienda Next 16.4; `reset()` solo renderiza y casi siempre vuelve a
// fallar. El `error` no se muestra.
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <ErrorScreen onRetry={retry} />;
}
