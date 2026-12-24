// Precarga de la primera página del directorio en el servidor (#302, ADR 0014). Un Server Component
// la pide a la API con un tope corto y la pasa a TanStack Query con `HydrationBoundary`: las
// tarjetas ya vienen en el HTML. Si la API no responde a tiempo no se hidrata nada y la pantalla
// pide los datos desde el navegador, con el aviso de RNF-10. Sin `'use client'`: lo usa el servidor.

import { merchantListResponseSchema, type MerchantListResponse } from '@cartio/shared';
import { dehydrate, QueryClient, type DehydratedState } from '@tanstack/react-query';

import { serverApiGet, type ServerApiDeps } from '../api/server-api';
import { parseMerchantFilters, toMerchantListApiQuery } from './filters';
import { merchantKeys } from './merchant-keys';

/** Los `searchParams` de una página de Next. */
export type PageSearchParams = Record<string, string | string[] | undefined>;

/**
 * Lee un parámetro como `URLSearchParams.get`: el primer valor, o `null`. Es lo que ve el
 * navegador con `useSearchParams`, así el servidor y el cliente arman las mismas claves.
 */
export function searchParamsReader(params: PageSearchParams): {
  get: (name: string) => string | null;
} {
  return {
    get(name) {
      const value = params[name];
      const first = Array.isArray(value) ? value[0] : value;
      return first ?? null;
    },
  };
}

/**
 * Estado hidratable de la primera página del listado público, o `null` si no se pudo precargar
 * (API dormida, sin `API_ORIGIN`) o si la vista es el mapa, que no usa el listado.
 */
export async function prefetchMerchantList(
  params: PageSearchParams,
  deps: ServerApiDeps = {},
): Promise<DehydratedState | null> {
  const reader = searchParamsReader(params);
  if (reader.get('view') === 'map') return null;

  const filters = parseMerchantFilters(reader);
  const queryClient = new QueryClient();

  // `prefetchInfiniteQuery` no lanza: una falla deja la consulta sin datos y `dehydrate` la omite.
  await queryClient.prefetchInfiniteQuery<
    MerchantListResponse,
    Error,
    unknown,
    readonly unknown[],
    string | undefined
  >({
    queryKey: merchantKeys.list(filters),
    initialPageParam: undefined,
    // Mismo cursor que el hook de la pantalla: la consulta hidratada tiene que ser la misma.
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    queryFn: async () => {
      const result = await serverApiGet(
        `/merchants${toMerchantListApiQuery(filters)}`,
        merchantListResponseSchema,
        deps,
      );
      if (result.status !== 'ok') throw new Error(`Sin listado del servidor: ${result.status}`);
      return result.data;
    },
  });

  const state = dehydrate(queryClient);
  return state.queries.length > 0 ? state : null;
}
