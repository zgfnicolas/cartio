// Precarga de la ficha de un comercio en el servidor (#302, ADR 0014): perfil, menú y primera página
// de reseñas, las tres anónimas igual que las pide el navegador. Si la API no responde a tiempo no
// se hidrata nada y la ficha se arma desde el navegador. Sin `'use client'`: lo usa el servidor.

import {
  menuResponseSchema,
  merchantProfileResponseSchema,
  publicReviewListResponseSchema,
  type MerchantProfileResponse,
  type PublicReviewListResponse,
} from '@cartio/shared';
import { dehydrate, QueryClient, type DehydratedState } from '@tanstack/react-query';

import { serverApiGet, type ServerApiDeps, type ServerApiParser } from '../api/server-api';
import { merchantProfileKeys } from './profile-keys';

export type MerchantProfilePrefetch = {
  state: DehydratedState | null;
  /** RN-24: la API contestó 404 (perfil, menú o reseñas): el comercio no existe o está desactivado. */
  notFound: boolean;
  /** El perfil recién leído, para los datos estructurados (#449). */
  profile?: MerchantProfileResponse;
};

export async function prefetchMerchantProfile(
  slug: string,
  deps: ServerApiDeps = {},
): Promise<MerchantProfilePrefetch> {
  const queryClient = new QueryClient();
  const base = `/merchants/${encodeURIComponent(slug)}`;
  let notFound = false;
  let profile: MerchantProfileResponse | undefined;

  async function fetchOrThrow<T>(path: string, schema: ServerApiParser<T>): Promise<T> {
    const result = await serverApiGet(path, schema, deps);
    if (result.status === 'not_found') notFound = true;
    if (result.status !== 'ok') throw new Error(`Sin datos del servidor: ${result.status}`);
    return result.data;
  }

  // En paralelo, para que el peor caso sea un solo tope y no tres. Ninguna lanza.
  await Promise.all([
    queryClient.prefetchQuery({
      queryKey: merchantProfileKeys.detail(slug),
      queryFn: async () => (profile = await fetchOrThrow(base, merchantProfileResponseSchema)),
    }),
    queryClient.prefetchQuery({
      queryKey: merchantProfileKeys.menu(slug),
      queryFn: () => fetchOrThrow(`${base}/menu`, menuResponseSchema),
    }),
    queryClient.prefetchInfiniteQuery<
      PublicReviewListResponse,
      Error,
      unknown,
      readonly unknown[],
      string | undefined
    >({
      queryKey: merchantProfileKeys.reviews(slug),
      initialPageParam: undefined,
      // Mismo cursor que el hook de la pantalla: la consulta hidratada tiene que ser la misma.
      getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
      queryFn: () => fetchOrThrow(`${base}/reviews`, publicReviewListResponseSchema),
    }),
  ]);

  const state = dehydrate(queryClient);
  return {
    state: state.queries.length > 0 ? state : null,
    notFound,
    ...(profile ? { profile } : {}),
  };
}
