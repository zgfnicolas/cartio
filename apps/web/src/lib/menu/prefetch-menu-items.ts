// Precarga de la primera página de `/platos` en el servidor (#446, ADR 0014).

import {
  publicMenuItemCatalogResponseSchema,
  type PublicMenuItemCatalogResponse,
} from '@cartio/shared';
import { dehydrate, QueryClient, type DehydratedState } from '@tanstack/react-query';

import { serverApiGet, type ServerApiDeps } from '../api/server-api';
import { searchParamsReader, type PageSearchParams } from '../merchants/prefetch-merchants';
import { parseMenuItemFilters, toMenuItemCatalogApiQuery } from './filters';
import { menuItemCatalogKeys } from './menu-item-keys';

/** Estado hidratable de la primera página de platos, o `null` si la API no respondió a tiempo. */
export async function prefetchMenuItems(
  params: PageSearchParams,
  deps: ServerApiDeps = {},
): Promise<DehydratedState | null> {
  const filters = parseMenuItemFilters(searchParamsReader(params));
  const queryClient = new QueryClient();

  await queryClient.prefetchInfiniteQuery<
    PublicMenuItemCatalogResponse,
    Error,
    unknown,
    readonly unknown[],
    string | undefined
  >({
    queryKey: menuItemCatalogKeys.list(filters),
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    queryFn: async () => {
      const result = await serverApiGet(
        `/menu-items${toMenuItemCatalogApiQuery(filters)}`,
        publicMenuItemCatalogResponseSchema,
        deps,
      );
      if (result.status !== 'ok') throw new Error(`Sin platos del servidor: ${result.status}`);
      return result.data;
    },
  });

  const state = dehydrate(queryClient);
  return state.queries.length > 0 ? state : null;
}
