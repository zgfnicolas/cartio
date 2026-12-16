'use client';

import { merchantMetricsResponseSchema } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';

export const merchantMetricsKey = (merchantId: string) => ['merchant-metrics', merchantId] as const;

export function useMerchantMetrics(merchantId: string) {
  const client = useSessionApiClient();
  return useQuery({
    queryKey: merchantMetricsKey(merchantId),
    queryFn: ({ signal }) =>
      client.get(`/merchants/${encodeURIComponent(merchantId)}/metrics`, {
        auth: true,
        response: merchantMetricsResponseSchema,
        signal,
      }),
  });
}
