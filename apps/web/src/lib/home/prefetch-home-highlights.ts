// Precarga de los destacados de la portada en el servidor (#446, ADR 0014).

import { homeHighlightsResponseSchema, type HomeHighlightsResponse } from '@cartio/shared';
import { dehydrate, QueryClient, type DehydratedState } from '@tanstack/react-query';

import { serverApiGet, type ServerApiDeps } from '../api/server-api';
import { homeKeys } from './home-keys';

/** Estado hidratable de los destacados, o `null` si la API no respondió a tiempo. */
export async function prefetchHomeHighlights(
  deps: ServerApiDeps = {},
): Promise<DehydratedState | null> {
  const queryClient = new QueryClient();

  await queryClient.prefetchQuery<HomeHighlightsResponse>({
    queryKey: homeKeys.highlights,
    queryFn: async () => {
      const result = await serverApiGet('/home/highlights', homeHighlightsResponseSchema, deps);
      if (result.status !== 'ok') throw new Error(`Sin destacados del servidor: ${result.status}`);
      return result.data;
    },
  });

  const state = dehydrate(queryClient);
  return state.queries.length > 0 ? state : null;
}
