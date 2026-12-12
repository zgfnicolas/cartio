'use client';

import { customerVisitHistoryResponseSchema } from '@cartio/shared';
import { useInfiniteQuery } from '@tanstack/react-query';

import { useSessionApiClient } from '../auth/session-provider';

export type CustomerVisitHistoryResponse = ReturnType<
  typeof customerVisitHistoryResponseSchema.parse
>;
export type CustomerVisitHistoryItem = CustomerVisitHistoryResponse['items'][number];

export const visitHistoryQueryKey = ['visit-history'] as const;

const DEFAULT_PAGE_LIMIT = 20;

export type UseVisitHistoryOptions = {
  enabled?: boolean;
  limit?: number;
};

/** Consulta el historial paginado de visitas del cliente, incluyendo anuladas (RN-25). */
export function useVisitHistory({
  enabled = true,
  limit = DEFAULT_PAGE_LIMIT,
}: UseVisitHistoryOptions = {}) {
  const client = useSessionApiClient();

  return useInfiniteQuery<CustomerVisitHistoryResponse>({
    queryKey: [...visitHistoryQueryKey, limit],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(limit) });
      if (typeof pageParam === 'string') {
        params.set('cursor', pageParam);
      }
      return client.get(`/me/visits?${params.toString()}`, {
        auth: true,
        response: customerVisitHistoryResponseSchema,
        signal,
      });
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
  });
}
