'use client';

import {
  createRedemptionRequestSchema,
  customerRedemptionsListResponseSchema,
  redemptionResponseSchema,
  type CustomerRedemptionsListResponse,
  type RedemptionResponse,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSessionApiClient } from '../auth/session-provider';
import { stampCardsQueryKey } from '../stamps/use-stamp-cards';

export const REDEMPTION_POLL_INTERVAL_MS = 3_000;

export const redemptionsQueryKey = ['redemptions'] as const;
export const pendingRedemptionsQueryKey = ['redemptions', 'pending'] as const;
export const redemptionDetailQueryKey = (redemptionId: string) =>
  ['redemptions', 'detail', redemptionId] as const;
export const merchantDeliveredRedemptionsQueryKey = (merchantId: string) =>
  ['redemptions', 'delivered', merchantId] as const;

export type UseRedemptionsOptions = {
  enabled?: boolean;
};

/** Consulta los canjes pendientes vigentes del cliente (RN-07). */
export function usePendingRedemptions({ enabled = true }: UseRedemptionsOptions = {}) {
  const client = useSessionApiClient();

  return useQuery<CustomerRedemptionsListResponse>({
    queryKey: pendingRedemptionsQueryKey,
    enabled,
    queryFn: ({ signal }) =>
      client.get('/me/redemptions?status=pending&limit=50', {
        auth: true,
        response: customerRedemptionsListResponseSchema,
        signal,
      }),
  });
}

/** Consulta los canjes entregados recientes del cliente en un comercio (04e-canjeado-mobile). */
export function useMerchantDeliveredRedemptions(
  merchantId: string | undefined,
  { enabled = true }: UseRedemptionsOptions = {},
) {
  const client = useSessionApiClient();

  return useQuery<CustomerRedemptionsListResponse>({
    queryKey: merchantDeliveredRedemptionsQueryKey(merchantId ?? ''),
    enabled: enabled && Boolean(merchantId),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        merchantId: merchantId ?? '',
        status: 'delivered',
        limit: '10',
      });
      return client.get(`/me/redemptions?${params.toString()}`, {
        auth: true,
        response: customerRedemptionsListResponseSchema,
        signal,
      });
    },
  });
}

export type UseRedemptionDetailOptions = {
  enabled?: boolean;
  pollIntervalMs?: number;
};

/**
 * Consulta un canje del cliente por ID y hace polling periódico mientras siga `pending` para
 * detectar entrega en caja, vencimiento o cancelación por otra regla (RN-07, RN-08, RN-24).
 */
export function useRedemption(
  redemptionId: string,
  { enabled = true, pollIntervalMs = REDEMPTION_POLL_INTERVAL_MS }: UseRedemptionDetailOptions = {},
) {
  const client = useSessionApiClient();

  return useQuery<RedemptionResponse>({
    queryKey: redemptionDetailQueryKey(redemptionId),
    enabled: enabled && redemptionId.length > 0,
    refetchInterval: (query) => (query.state.data?.status === 'pending' ? pollIntervalMs : false),
    refetchIntervalInBackground: false,
    queryFn: ({ signal }) =>
      client.get(`/me/redemptions/${encodeURIComponent(redemptionId)}`, {
        auth: true,
        response: redemptionResponseSchema,
        signal,
      }),
  });
}

export type RequestRedemptionVariables = {
  rewardId: string;
  idempotencyKey: string;
};

/** Pide un canje en el servidor (POST /me/redemptions) con clave de idempotencia (RN-07). */
export function useRequestRedemption() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();

  return useMutation<RedemptionResponse, Error, RequestRedemptionVariables>({
    mutationFn: ({ rewardId, idempotencyKey }) =>
      client.post('/me/redemptions', {
        auth: true,
        idempotencyKey,
        request: createRedemptionRequestSchema,
        body: { rewardId },
        response: redemptionResponseSchema,
      }),
    onSuccess: (redemption) => {
      queryClient.setQueryData(redemptionDetailQueryKey(redemption.id), redemption);
      void queryClient.invalidateQueries({ queryKey: pendingRedemptionsQueryKey });
      void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
    },
  });
}

/** Cancela un canje pendiente del cliente (POST /me/redemptions/:id/cancel, RN-07). */
export function useCancelRedemption() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();

  return useMutation<RedemptionResponse, Error, string>({
    mutationFn: (redemptionId) =>
      client.post(`/me/redemptions/${encodeURIComponent(redemptionId)}/cancel`, {
        auth: true,
        response: redemptionResponseSchema,
      }),
    onSuccess: (redemption) => {
      queryClient.setQueryData(redemptionDetailQueryKey(redemption.id), redemption);
      void queryClient.invalidateQueries({ queryKey: pendingRedemptionsQueryKey });
      void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
    },
  });
}
