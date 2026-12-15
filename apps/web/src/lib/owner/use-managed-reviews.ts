'use client';

import {
  managedReviewListResponseSchema,
  reviewReplyRequestSchema,
  reviewReplyResponseSchema,
  type ManagedReviewListQuery,
  type ReviewReplyRequest,
} from '@cartio/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { merchantProfileKeys } from '@/lib/merchant-profile/use-merchant-profile';

export const managedReviewKey = (merchantId: string) => ['managed-reviews', merchantId];

export function useManagedReviews(merchantId: string, filter: ManagedReviewListQuery['filter']) {
  const client = useSessionApiClient();
  return useInfiniteQuery({
    queryKey: [...managedReviewKey(merchantId), filter],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ filter });
      if (pageParam) query.set('cursor', pageParam);
      return client.get(
        `/merchants/${encodeURIComponent(merchantId)}/reviews/management?${query}`,
        {
          auth: true,
          response: managedReviewListResponseSchema,
          signal,
        },
      );
    },
    getNextPageParam: (page) => page.nextCursor,
  });
}

type ReplyAction = { kind: 'create' | 'edit'; body: ReviewReplyRequest } | { kind: 'delete' };

export function useOwnerReply(merchantId: string, reviewId: string) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const path = `/reviews/${encodeURIComponent(reviewId)}/reply`;
  return useMutation({
    mutationFn: async (action: ReplyAction) => {
      if (action.kind === 'delete') {
        await client.delete(path, { auth: true });
        return;
      }
      const options = {
        auth: true,
        body: action.body,
        request: reviewReplyRequestSchema,
        response: reviewReplyResponseSchema,
      };
      if (action.kind === 'create') await client.post(path, options);
      else await client.patch(path, options);
    },
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: managedReviewKey(merchantId) }),
        cache.invalidateQueries({ queryKey: [...merchantProfileKeys.all, 'reviews'] }),
      ]);
    },
  });
}
