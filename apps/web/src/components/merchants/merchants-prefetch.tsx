import { HydrationBoundary } from '@tanstack/react-query';

import { prefetchMerchantList, type PageSearchParams } from '@/lib/merchants/prefetch-merchants';

import { MerchantsCatalog } from './merchants-catalog';

/**
 * Server Component de `/comercios` (#302, #446, ADR 0014): pide en el servidor la primera página del listado y
 * se la pasa a TanStack Query, así las tarjetas ya vienen en el HTML. Si la API no responde a
 * tiempo, `HydrationBoundary` no hidrata nada y la pantalla pide los datos desde el navegador.
 */
export async function MerchantsPrefetch({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const state = await prefetchMerchantList(await searchParams);
  return (
    <HydrationBoundary state={state}>
      <MerchantsCatalog />
    </HydrationBoundary>
  );
}
