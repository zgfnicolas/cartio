'use client';

import {
  cashierPendingRedemptionsResponseSchema,
  cashierRedemptionCodeRequestSchema,
  cashierRedemptionDeliverResponseSchema,
  cashierRedemptionPreviewResponseSchema,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';

export function useCashierRedemptions(merchantId: string, showPending: boolean) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}/redemptions`;
  const key = ['cashier', merchantId, 'pending-redemptions'];
  const pending = useQuery({
    queryKey: key,
    enabled: showPending,
    queryFn: ({ signal }) =>
      client.get(`${path}/pending`, {
        auth: true,
        response: cashierPendingRedemptionsResponseSchema,
        signal,
      }),
  });
  const preview = useMutation({
    networkMode: 'always',
    gcTime: 0,
    mutationFn: ({ code, signal }: { code: string; signal: AbortSignal }) =>
      client.post(`${path}/preview`, {
        auth: true,
        body: { code },
        request: cashierRedemptionCodeRequestSchema,
        response: cashierRedemptionPreviewResponseSchema,
        signal,
      }),
  });
  const deliver = useMutation({
    networkMode: 'always',
    gcTime: 0,
    mutationFn: ({
      code,
      idempotencyKey,
      signal,
    }: {
      code: string;
      idempotencyKey: string;
      signal: AbortSignal;
    }) =>
      client.post(`${path}/deliver`, {
        auth: true,
        body: { code },
        request: cashierRedemptionCodeRequestSchema,
        response: cashierRedemptionDeliverResponseSchema,
        idempotencyKey,
        signal,
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  return { pending, preview, deliver };
}
