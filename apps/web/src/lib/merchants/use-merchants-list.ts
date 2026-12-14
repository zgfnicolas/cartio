'use client';

import {
  merchantListResponseSchema,
  type MerchantListResponse,
  type MerchantLocation,
} from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import { toMerchantListApiQuery, type MerchantFilters } from './filters';
import type { MapViewport } from './map';

export const merchantKeys = {
  all: ['merchants'] as const,
  lists: () => [...merchantKeys.all, 'list'] as const,
  list: (filters: MerchantFilters) => [...merchantKeys.lists(), filters] as const,
  nearbyLists: () => [...merchantKeys.all, 'nearby'] as const,
  nearby: (filters: MerchantFilters, location: MerchantLocation | null) =>
    [...merchantKeys.nearbyLists(), filters, location] as const,
  mapAreas: () => [...merchantKeys.all, 'map'] as const,
  map: (filters: MerchantFilters, viewport: MapViewport | null) =>
    [...merchantKeys.mapAreas(), filters, viewport] as const,
};

export type UseMerchantsListOptions = {
  enabled?: boolean | undefined;
};

export function useMerchantsList(filters: MerchantFilters, options: UseMerchantsListOptions = {}) {
  const { enabled = true } = options;

  return useInfiniteQuery<MerchantListResponse>({
    queryKey: merchantKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    enabled,
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      return apiClient.get(`/merchants${toMerchantListApiQuery(filters, cursor)}`, {
        response: merchantListResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
}
