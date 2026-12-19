'use client';

import { merchantListResponseSchema, type MerchantListResponse } from '@cartio/shared';
import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import { toMerchantListApiQuery, type MerchantFilters } from './filters';
import { merchantKeys } from './merchant-keys';

// Las claves viven en `merchant-keys.ts` (sin `'use client'`) para que las use el servidor (#302).
export { merchantKeys };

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
