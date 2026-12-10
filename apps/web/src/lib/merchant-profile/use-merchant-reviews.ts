'use client';

import { publicReviewListResponseSchema, type PublicReviewListResponse } from '@cartio/shared';
import { useInfiniteQuery } from '@tanstack/react-query';

import { apiClient } from '../api/client';
import { merchantProfileKeys } from './use-merchant-profile';

export function useMerchantReviews(slug: string) {
  return useInfiniteQuery<PublicReviewListResponse>({
    queryKey: merchantProfileKeys.reviews(slug),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const cursor = typeof pageParam === 'string' ? pageParam : undefined;
      const query = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : '';
      return apiClient.get(`/merchants/${encodeURIComponent(slug)}/reviews${query}`, {
        response: publicReviewListResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
