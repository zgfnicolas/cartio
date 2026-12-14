'use client';

import { merchantQrResponseSchema, merchantQrStatusSchema } from '@cartio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ApiError } from '@/lib/api/api-error';
import { useSessionApiClient } from '@/lib/auth/session-provider';

/** RN-03 / ADR 0007: el token dura 60 s, se renueva cada 30 s y la caja consulta cada 2 s. */
export const MERCHANT_QR_REFRESH_MS = 30_000;
export const MERCHANT_QR_TTL_MS = 60_000;
export const MERCHANT_QR_POLL_MS = 2_000;

export const merchantQrKeys = {
  token: (merchantId: string) => ['merchant-qr', merchantId] as const,
  status: (merchantId: string, jti: string) => ['merchant-qr-status', merchantId, jti] as const,
};

export type IssuedMerchantQr = {
  token: string;
  jti: string;
  expiresAt: string;
  receivedAt: number;
};

// RN-21, RN-24: solo códigos de membresía revocada o comercio inactivo/inexistente.
function isAccessError(error: unknown): boolean {
  return error instanceof ApiError && ['forbidden', 'not_found'].includes(error.code);
}

/**
 * Emite y renueva cada 30 s el QR del comercio (solo cuando el operador lo pide), y consulta cada
 * 2 s si algún cliente lo escaneó (RN-01). Durante la ventana de solapamiento (< 60 s + 2 s de
 * margen) sigue consultando también los `jti` anteriores vigentes para no perder escaneos
 * ocurridos justo al rotar el QR (RN-03).
 */
export function useMerchantQr(merchantId: string, enabled: boolean) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const [usedBy, setUsedBy] = useState<string | null>(null);
  const [accessLost, setAccessLost] = useState(false);
  const [expiredOnServer, setExpiredOnServer] = useState(false);
  const [expiredLocally, setExpiredLocally] = useState(false);
  const [activeQrs, setActiveQrs] = useState<IssuedMerchantQr[]>([]);

  const expired = expiredOnServer || expiredLocally;
  // RN-03: tras vencer (en servidor o por TTL de 60 s), no vuelve a emitir hasta `regenerate()`.
  const canIssue = enabled && usedBy === null && !accessLost && !expired;

  const qrQuery = useQuery({
    queryKey: merchantQrKeys.token(merchantId),
    enabled: canIssue,
    staleTime: 0,
    // RN-03: token de un solo uso; nunca conservar en caché al salir y volver a entrar.
    gcTime: 0,
    retry: false,
    refetchInterval: canIssue ? MERCHANT_QR_REFRESH_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) =>
      client.post(`/merchants/${encodeURIComponent(merchantId)}/qr`, {
        auth: true,
        response: merchantQrResponseSchema,
        signal,
      }),
  });

  if (qrQuery.data && qrQuery.data.jti !== activeQrs[0]?.jti) {
    const receivedAt = qrQuery.dataUpdatedAt;
    const next: IssuedMerchantQr = {
      token: qrQuery.data.token,
      jti: qrQuery.data.jti,
      expiresAt: qrQuery.data.expiresAt,
      receivedAt,
    };
    const stillValid = activeQrs.filter(
      (item) => receivedAt - item.receivedAt < MERCHANT_QR_TTL_MS,
    );
    setActiveQrs([next, ...stillValid]);
    if (expiredOnServer) setExpiredOnServer(false);
    if (expiredLocally) setExpiredLocally(false);
  }

  if (qrQuery.isError && isAccessError(qrQuery.error) && !accessLost) {
    setAccessLost(true);
  }

  const current = activeQrs[0] ?? null;
  const previousQrs = activeQrs.slice(1);
  const canPoll = enabled && usedBy === null && !accessLost && current !== null && !expired;
  const currentJti = current?.jti ?? 'none';

  useEffect(() => {
    if (!enabled || !current || expired || usedBy !== null || accessLost) return;
    const remainingMs = Math.max(0, current.receivedAt + MERCHANT_QR_TTL_MS - Date.now());
    const timer = setTimeout(() => setExpiredLocally(true), remainingMs);
    return () => clearTimeout(timer);
  }, [enabled, current, expired, usedBy, accessLost]);

  useEffect(() => {
    return () => {
      queryClient.removeQueries({ queryKey: merchantQrKeys.token(merchantId) });
      queryClient.removeQueries({ queryKey: ['merchant-qr-status', merchantId] });
    };
  }, [merchantId, queryClient]);

  const statusQuery = useQuery({
    queryKey: merchantQrKeys.status(merchantId, currentJti),
    enabled: canPoll,
    staleTime: 0,
    gcTime: 0,
    retry: false,
    refetchInterval: canPoll ? MERCHANT_QR_POLL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: async ({ signal }) => {
      const statusPath = (jti: string) =>
        `/merchants/${encodeURIComponent(merchantId)}/qr/${encodeURIComponent(jti)}`;
      const currentStatus = await client.get(statusPath(currentJti), {
        auth: true,
        response: merchantQrStatusSchema,
        signal,
      });
      if (currentStatus.status === 'used') return currentStatus;
      const now = Date.now();
      for (const prev of previousQrs) {
        if (now - prev.receivedAt >= MERCHANT_QR_TTL_MS + MERCHANT_QR_POLL_MS) continue;
        try {
          const prevStatus = await client.get(statusPath(prev.jti), {
            auth: true,
            response: merchantQrStatusSchema,
            signal,
          });
          if (prevStatus.status === 'used') return prevStatus;
        } catch {
          // Si el QR anterior venció o falló su consulta, prevalece el estado del QR actual.
        }
      }
      return currentStatus;
    },
  });

  if (statusQuery.data?.status === 'used' && usedBy === null) {
    setUsedBy(statusQuery.data.firstName);
  }

  if (statusQuery.data?.status === 'expired' && !expiredOnServer) {
    setExpiredOnServer(true);
  }

  if (statusQuery.isError && isAccessError(statusQuery.error) && !accessLost) {
    setAccessLost(true);
  }

  const { refetch } = qrQuery;
  function regenerate() {
    if (accessLost || usedBy !== null) return;
    const wasExpired = expired;
    setExpiredOnServer(false);
    setExpiredLocally(false);
    setActiveQrs([]);
    queryClient.removeQueries({ queryKey: merchantQrKeys.token(merchantId) });
    if (!wasExpired) void refetch();
  }

  return {
    qr: current,
    usedBy,
    accessLost,
    expired,
    isPending: qrQuery.isPending,
    isPaused: qrQuery.fetchStatus === 'paused',
    isFetching: qrQuery.isFetching,
    isError: qrQuery.isError,
    error: qrQuery.error,
    pollFailed:
      statusQuery.fetchStatus === 'paused' ||
      (statusQuery.errorUpdatedAt > 0 && statusQuery.errorUpdatedAt >= statusQuery.dataUpdatedAt),
    regenerate,
  };
}
