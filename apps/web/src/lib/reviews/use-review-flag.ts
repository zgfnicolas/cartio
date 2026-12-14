'use client';

import {
  createReviewFlagRequestSchema,
  reviewFlagResponseSchema,
  type CreateReviewFlagRequest,
} from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';

import { useSessionApiClient } from '@/lib/auth/session-provider';

export function useReviewFlag(reviewId: string) {
  const client = useSessionApiClient();
  return useMutation({
    mutationFn: (input: CreateReviewFlagRequest) => {
      const body = createReviewFlagRequestSchema.parse(input);
      return client.post(`/reviews/${encodeURIComponent(reviewId)}/flags`, {
        auth: true,
        request: createReviewFlagRequestSchema,
        body,
        response: reviewFlagResponseSchema,
      });
    },
  });
}
