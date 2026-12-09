'use client';

import { merchantListResponseSchema, type MerchantListResponse } from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import { toMerchantListApiQuery, type MerchantFilters } from './filters';

export const merchantKeys = {
  all: ['merchants'] as const,
  lists: () => [...merchantKeys.all, 'list'] as const,
  list: (filters: MerchantFilters) => [...merchantKeys.lists(), filters] as const,
};

export function useMerchantsList(filters: MerchantFilters) {
  return useInfiniteQuery<MerchantListResponse>({
    queryKey: merchantKeys.list(filters),
    initialPageParam: undefined as string | undefined,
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
