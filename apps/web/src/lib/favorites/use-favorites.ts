'use client';

import {
  favoriteListResponseSchema,
  type FavoriteListResponse,
  type FavoriteMerchant,
  type MerchantCard,
  type MerchantProfileResponse,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from '../auth/session-provider';

export const favoriteKeys = {
  list: ['me', 'favorites'] as const,
  mutations: ['me', 'favorites', 'mutation'] as const,
};

export function useFavorites() {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery<FavoriteListResponse>({
    queryKey: favoriteKeys.list,
    queryFn: ({ signal }) =>
      client.get('/me/favorites', { auth: true, response: favoriteListResponseSchema, signal }),
    enabled: status === 'authenticated',
    // La invalidación de la mutación manda; los botones se suscriben a la misma lista sin
    // volver a pedirla apenas aparece cada tarjeta.
    staleTime: 30_000,
    retryOnMount: false,
  });
}

type FavoriteSource = MerchantCard | MerchantProfileResponse;

function toFavorite(merchant: FavoriteSource): FavoriteMerchant {
  return {
    id: merchant.id,
    slug: merchant.slug,
    name: merchant.name,
    typeSlug: merchant.typeSlug,
    address: merchant.address,
    priceRange: merchant.priceRange,
    logoUrl: merchant.logoUrl,
    coverUrl: merchant.coverUrl,
    averageScore: merchant.averageScore,
    reviewCount: merchant.reviewCount,
    isNew: merchant.isNew,
    openNow: merchant.openNow,
    favoritedAt: new Date().toISOString(),
  };
}

/** Un recurso privado compartido por tarjeta, ficha y la página de favoritos. */
export function useToggleFavorite(merchant: FavoriteSource) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const path = `/me/favorites/${merchant.id}`;

  return useMutation({
    mutationKey: [...favoriteKeys.mutations, merchant.id],
    scope: { id: `favorite:${merchant.id}` },
    mutationFn: (nextFavorite: boolean) =>
      nextFavorite ? client.put(path, { auth: true }) : client.delete(path, { auth: true }),
    onMutate: async (nextFavorite) => {
      await queryClient.cancelQueries({ queryKey: favoriteKeys.list });
      // Guardamos la identidad de la query: al cambiar de sesión se destruye la caché,
      // y un rollback tardío no puede insertar favoritos del Usuario anterior.
      const query = queryClient.getQueryCache().find({ queryKey: favoriteKeys.list, exact: true });
      const list = queryClient.getQueryData<FavoriteListResponse>(favoriteKeys.list);
      const index = list?.items.findIndex((item) => item.id === merchant.id) ?? -1;
      const previous = index < 0 ? undefined : list?.items[index];
      if (list) {
        queryClient.setQueryData<FavoriteListResponse>(favoriteKeys.list, {
          items: nextFavorite
            ? previous
              ? list.items
              : [toFavorite(merchant), ...list.items]
            : list.items.filter((item) => item.id !== merchant.id),
        });
      }
      return { query, previous, index };
    },
    onError: (_error, _nextFavorite, context) => {
      if (
        !context?.query ||
        context.query !==
          queryClient.getQueryCache().find({ queryKey: favoriteKeys.list, exact: true })
      )
        return;
      queryClient.setQueryData<FavoriteListResponse>(favoriteKeys.list, (list) => {
        if (!list) return list;
        const without = list.items.filter((item) => item.id !== merchant.id);
        if (!context.previous) return { items: without };
        const items = [...without];
        items.splice(context.index, 0, context.previous);
        return { items };
      });
    },
    onSettled: (_data, _error, _nextFavorite, context) => {
      if (
        context?.query ===
          queryClient.getQueryCache().find({ queryKey: favoriteKeys.list, exact: true }) &&
        queryClient.isMutating({ mutationKey: favoriteKeys.mutations }) === 1
      ) {
        void queryClient.invalidateQueries({ queryKey: favoriteKeys.list });
      }
    },
  });
}
