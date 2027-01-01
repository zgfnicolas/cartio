import { HydrationBoundary } from '@tanstack/react-query';

import { HomeLanding } from '@/components/merchants/home-landing';
import { prefetchHomeHighlights } from '@/lib/home/prefetch-home-highlights';

/**
 * Server Component del inicio (#446, ADR 0014): pide los destacados en el servidor. Si la API no
 * responde a tiempo, `HydrationBoundary` no hidrata nada y la pantalla los pide desde el navegador.
 */
export async function HomePrefetch({ hasSessionCookie }: { hasSessionCookie: boolean }) {
  const state = await prefetchHomeHighlights();
  return (
    <HydrationBoundary state={state}>
      <HomeLanding hasSessionCookie={hasSessionCookie} />
    </HydrationBoundary>
  );
}
