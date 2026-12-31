'use client';

import {
  publicMenuItemCatalogResponseSchema,
  type PublicMenuItemCatalogResponse,
} from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';

import { toMenuItemCatalogApiQuery, type MenuItemCatalogFilters } from './filters';
import { menuItemCatalogKeys } from './menu-item-keys';

export function useMenuItemsCatalog(filters: MenuItemCatalogFilters) {
  return useInfiniteQuery<PublicMenuItemCatalogResponse>({
    queryKey: menuItemCatalogKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    staleTime: 60_000,
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      return apiClient.get(`/menu-items${toMenuItemCatalogApiQuery(filters, cursor)}`, {
        response: publicMenuItemCatalogResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
