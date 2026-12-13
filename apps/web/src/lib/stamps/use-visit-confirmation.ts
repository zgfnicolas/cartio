'use client';

import { customerVisitHistoryResponseSchema } from '@cartio/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';

import { useSessionApiClient } from '../auth/session-provider';
import { stampCardsQueryKey } from './use-stamp-cards';
import { visitHistoryQueryKey, type CustomerVisitHistoryItem } from './use-visit-history';

/** Cada cuánto se pregunta si la caja ya confirmó la visita (decisión 2 del plan de #207). */
export const VISIT_CONFIRMATION_POLL_MS = 4_000;

export const visitConfirmationKeys = {
  all: ['visit-confirmation'] as const,
};

export type UseVisitConfirmationOptions = {
  /**
   * Cuándo se emitió el primer QR de esta pantalla, en milisegundos y con el reloj del servidor.
   * `null` mientras no haya QR: no hay nada que confirmar y no se consulta.
   */
  since: number | null;
};

/**
 * Detecta que la caja confirmó la visita mientras el cliente muestra su QR. La API no avisa que la
 * caja escaneó (la vista previa no consume el token), así que lo único que el cliente puede ver es la
 * visita ya creada: se consulta `GET /me/visits?limit=1` y es la confirmación si se creó después de
 * que se emitió el QR. Las dos horas son del servidor de la API, así que no importa el reloj del
 * celular ni si la primera consulta tarda o falla.
 *
 * Solo lee: el sello lo suma el servidor al validar la visita, nunca el celular (RN-01).
 */
export function useVisitConfirmation({ since }: UseVisitConfirmationOptions) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const [confirmedVisit, setConfirmedVisit] = useState<CustomerVisitHistoryItem | null>(null);
  // Solo el pedido de "Actualizar": las consultas de cada 4 s no tienen que mover el botón.
  const [manualRefreshing, setManualRefreshing] = useState(false);

  const query = useQuery({
    queryKey: visitConfirmationKeys.all,
    // Confirmada la visita no hace falta seguir preguntando.
    enabled: since !== null && confirmedVisit === null,
    staleTime: 0,
    // Nada de caché al salir de la pantalla.
    gcTime: 0,
    // Solo con la pantalla visible: no consulta de fondo.
    refetchInterval: VISIT_CONFIRMATION_POLL_MS,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      client.get('/me/visits?limit=1', {
        auth: true,
        response: customerVisitHistoryResponseSchema,
        signal,
      }),
  });

  const latest = query.data?.items[0] ?? null;
  if (
    since !== null &&
    confirmedVisit === null &&
    latest !== null &&
    // RN-25: una visita anulada no confirma nada.
    !latest.voided &&
    Date.parse(latest.createdAt) >= since
  ) {
    setConfirmedVisit(latest);
  }

  // Con la visita nueva, Mis sellos y el historial se piden de nuevo en vez de mostrar lo anterior.
  useEffect(() => {
    if (confirmedVisit === null) return;
    void queryClient.invalidateQueries({ queryKey: visitHistoryQueryKey });
    void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
  }, [confirmedVisit, queryClient]);

  // Sin conexión, TanStack Query no falla la consulta: la deja en pausa hasta que vuelva.
  const paused = query.fetchStatus === 'paused';
  const { refetch } = query;

  return {
    visit: confirmedVisit,
    /** Consulta en el momento ("Actualizar"). */
    refresh: () => {
      setManualRefreshing(true);
      void refetch().finally(() => setManualRefreshing(false));
    },
    isRefreshing: manualRefreshing && !paused,
    /**
     * No hay conexión, o la última consulta que terminó falló. No usa `isError`: sin datos, TanStack
     * Query lo apaga en cada reintento y el aviso parpadearía.
     */
    failed: paused || (query.errorUpdatedAt > 0 && query.errorUpdatedAt >= query.dataUpdatedAt),
  };
}
