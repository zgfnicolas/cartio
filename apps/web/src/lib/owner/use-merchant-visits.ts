'use client';

import {
  merchantVisitHistoryResponseSchema,
  voidVisitRequestSchema,
  voidVisitResponseSchema,
} from '@cartio/shared';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { merchantAnalyticsRootKey } from './use-merchant-analytics';
import { merchantMetricsKey } from './use-merchant-metrics';

/** Las visitas de las últimas 24 h del comercio, que son las que se pueden anular (RN-25). */
export function useMerchantVisits(merchantId: string) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}/visits`;
  const queryKey = ['merchant-visits', merchantId];

  const list = useInfiniteQuery({
    queryKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const query = new URLSearchParams({ window: '24h', limit: '50' });
      if (pageParam) query.set('cursor', pageParam);
      return client.get(`${path}?${query.toString()}`, {
        auth: true,
        response: merchantVisitHistoryResponseSchema,
        signal,
      });
    },
    getNextPageParam: (page) => page.nextCursor,
  });
  const voidVisit = useMutation({
    mutationFn: ({ visitId, reason }: { visitId: string; reason: string }) =>
      client.post(`${path}/${encodeURIComponent(visitId)}/void`, {
        auth: true,
        request: voidVisitRequestSchema,
        response: voidVisitResponseSchema,
        body: { reason },
      }),
    // También si falla: el rechazo suele decir que la visita cambió.
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: merchantMetricsKey(merchantId) });
      void queryClient.invalidateQueries({ queryKey: merchantAnalyticsRootKey(merchantId) });
    },
  });

  return { list, voidVisit };
}
