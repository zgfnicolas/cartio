'use client';

import { customerQrResponseSchema } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { useSessionApiClient } from '../auth/session-provider';

/** RN-03 / ADR 0007: el token dura 60 s y la pantalla lo renueva cada 30 s. */
export const CUSTOMER_QR_REFRESH_MS = 30_000;
export const CUSTOMER_QR_TTL_MS = 60_000;

export const customerQrKeys = {
  all: ['customer-qr'] as const,
};

export function useCustomerQr(enabled: boolean) {
  const client = useSessionApiClient();

  return useQuery({
    queryKey: customerQrKeys.all,
    enabled,
    staleTime: 0,
    // RN-03: token de un solo uso; nunca conservar en caché al salir y volver a entrar.
    gcTime: 0,
    refetchInterval: enabled ? CUSTOMER_QR_REFRESH_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      client.post('/me/qr', {
        auth: true,
        response: customerQrResponseSchema,
        signal,
      }),
  });
}
