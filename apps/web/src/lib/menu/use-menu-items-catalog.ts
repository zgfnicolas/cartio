'use client';

import {
  publicMenuItemCatalogResponseSchema,
  type MenuItemCatalogSort,
  type PublicMenuItemCatalogResponse,
  type PublicMenuItemMerchant,
} from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';
import type { MenuItemTag } from '@/lib/merchant-labels';

export type MenuItemCatalogFilters = {
  q?: string | undefined;
  merchantType?: PublicMenuItemMerchant['typeSlug'] | undefined;
  tag?: MenuItemTag | undefined;
  maxPriceCents?: number | undefined;
  openNow?: boolean | undefined;
  sort?: MenuItemCatalogSort | undefined;
};

export const menuItemCatalogKeys = {
  all: ['menu-items-catalog'] as const,
  list: (filters: MenuItemCatalogFilters) => ['menu-items-catalog', filters] as const,
};

function toMenuCatalogQuery(filters: MenuItemCatalogFilters, cursor?: string): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.merchantType) params.set('merchantType', filters.merchantType);
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.maxPriceCents !== undefined) {
    params.set('maxPriceCents', String(filters.maxPriceCents));
  }
  if (filters.openNow) params.set('openNow', 'true');
  if (filters.sort && filters.sort !== 'score') params.set('sort', filters.sort);
  params.set('limit', '9');
  if (cursor) params.set('cursor', cursor);
  const serialized = params.toString();
  return serialized ? `?${serialized}` : '';
}

export function useMenuItemsCatalog(filters: MenuItemCatalogFilters) {
  return useInfiniteQuery<PublicMenuItemCatalogResponse>({
    queryKey: menuItemCatalogKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    staleTime: 60_000,
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      return apiClient.get(`/menu-items${toMenuCatalogQuery(filters, cursor)}`, {
        response: publicMenuItemCatalogResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
