'use client';

import { stampCardsResponseSchema, type StampCardsResponse } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { useSessionApiClient } from '../auth/session-provider';

export const stampCardsQueryKey = ['stamp-cards'] as const;

export type UseStampCardsOptions = {
  enabled?: boolean;
};

/** Consulta los cartones de sellos vigentes del cliente autenticado (RN-06, RN-24, RN-26). */
export function useStampCards({ enabled = true }: UseStampCardsOptions = {}) {
  const client = useSessionApiClient();

  return useQuery<StampCardsResponse>({
    queryKey: stampCardsQueryKey,
    enabled,
    queryFn: ({ signal }) =>
      client.get('/me/stamp-cards', {
        auth: true,
        response: stampCardsResponseSchema,
        signal,
      }),
  });
}
