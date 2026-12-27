'use client';

import {
  merchantAnalyticsCustomersResponseSchema,
  merchantAnalyticsDiagnosisResponseSchema,
  merchantAnalyticsLoyaltyResponseSchema,
  merchantAnalyticsOperationsResponseSchema,
  merchantAnalyticsOverviewResponseSchema,
  merchantOkrTargetsResponseSchema,
  upsertMerchantOkrTargetsRequestSchema,
  type UpsertMerchantOkrTargetsRequest,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { toApiQueryString, type AnalyticsFilterState } from './analytics-filters';

export const merchantAnalyticsKey = (merchantId: string, section: string, queryString: string) =>
  ['merchant-analytics', merchantId, section, queryString] as const;

function buildPath(merchantId: string, section: string, filters: AnalyticsFilterState) {
  const qs = toApiQueryString(filters);
  const base = `/merchants/${encodeURIComponent(merchantId)}/metrics/${section}`;
  return qs ? `${base}?${qs}` : base;
}

export function useMerchantAnalyticsOverview(
  merchantId: string,
  filters: AnalyticsFilterState,
  enabled = true,
) {
  const client = useSessionApiClient();
  const qs = toApiQueryString(filters);
  return useQuery({
    queryKey: merchantAnalyticsKey(merchantId, 'overview', qs),
    enabled,
    queryFn: ({ signal }) =>
      client.get(buildPath(merchantId, 'overview', filters), {
        auth: true,
        response: merchantAnalyticsOverviewResponseSchema,
        signal,
      }),
  });
}

export function useMerchantAnalyticsOperations(
  merchantId: string,
  filters: AnalyticsFilterState,
  enabled: boolean,
) {
  const client = useSessionApiClient();
  const qs = toApiQueryString(filters);
  return useQuery({
    queryKey: merchantAnalyticsKey(merchantId, 'operations', qs),
    enabled,
    queryFn: ({ signal }) =>
      client.get(buildPath(merchantId, 'operations', filters), {
        auth: true,
        response: merchantAnalyticsOperationsResponseSchema,
        signal,
      }),
  });
}

export function useMerchantAnalyticsCustomers(
  merchantId: string,
  filters: AnalyticsFilterState,
  enabled: boolean,
) {
  const client = useSessionApiClient();
  const qs = toApiQueryString(filters);
  return useQuery({
    queryKey: merchantAnalyticsKey(merchantId, 'customers', qs),
    enabled,
    queryFn: ({ signal }) =>
      client.get(buildPath(merchantId, 'customers', filters), {
        auth: true,
        response: merchantAnalyticsCustomersResponseSchema,
        signal,
      }),
  });
}

export function useMerchantAnalyticsLoyalty(
  merchantId: string,
  filters: AnalyticsFilterState,
  enabled: boolean,
) {
  const client = useSessionApiClient();
  const qs = toApiQueryString(filters);
  return useQuery({
    queryKey: merchantAnalyticsKey(merchantId, 'loyalty', qs),
    enabled,
    queryFn: ({ signal }) =>
      client.get(buildPath(merchantId, 'loyalty', filters), {
        auth: true,
        response: merchantAnalyticsLoyaltyResponseSchema,
        signal,
      }),
  });
}

export function useMerchantAnalyticsDiagnosis(
  merchantId: string,
  filters: AnalyticsFilterState,
  enabled: boolean,
) {
  const client = useSessionApiClient();
  const qs = toApiQueryString(filters);
  return useQuery({
    queryKey: merchantAnalyticsKey(merchantId, 'diagnosis', qs),
    enabled,
    queryFn: ({ signal }) =>
      client.get(buildPath(merchantId, 'diagnosis', filters), {
        auth: true,
        response: merchantAnalyticsDiagnosisResponseSchema,
        signal,
      }),
  });
}

export function useMerchantOkrGoals(merchantId: string, enabled: boolean) {
  const client = useSessionApiClient();
  return useQuery({
    queryKey: ['merchant-analytics', merchantId, 'goals'] as const,
    enabled,
    queryFn: ({ signal }) =>
      client.get(`/merchants/${encodeURIComponent(merchantId)}/metrics/goals`, {
        auth: true,
        response: merchantOkrTargetsResponseSchema,
        signal,
      }),
  });
}

export const merchantAnalyticsRootKey = (merchantId: string) =>
  ['merchant-analytics', merchantId] as const;

export function useUpdateMerchantOkrGoals(merchantId: string) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpsertMerchantOkrTargetsRequest) =>
      client.put(`/merchants/${encodeURIComponent(merchantId)}/metrics/goals`, {
        auth: true,
        request: upsertMerchantOkrTargetsRequestSchema,
        body,
        response: merchantOkrTargetsResponseSchema,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: merchantAnalyticsRootKey(merchantId) });
    },
  });
}
