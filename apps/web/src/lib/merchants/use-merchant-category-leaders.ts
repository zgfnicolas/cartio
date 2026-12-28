'use client';

import {
  merchantCategoryLeadersResponseSchema,
  type MerchantCategoryLeadersResponse,
} from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { apiClient } from '@/lib/api/client';

export const merchantCategoryLeadersKey = ['merchants', 'category-leaders'] as const;

export function useMerchantCategoryLeaders() {
  return useQuery<MerchantCategoryLeadersResponse>({
    queryKey: merchantCategoryLeadersKey,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      apiClient.get('/merchants/category-leaders', {
        response: merchantCategoryLeadersResponseSchema,
        signal,
      }),
  });
}
