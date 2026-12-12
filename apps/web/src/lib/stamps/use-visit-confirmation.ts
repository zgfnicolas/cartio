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

/**
 * - `checking`: todavía no llegó la primera respuesta, que fija la base.
 * - `waiting`: hay base y no apareció ninguna visita nueva.
 * - `confirmed`: apareció una visita nueva y no anulada.
 */
export type VisitConfirmationStatus = 'checking' | 'waiting' | 'confirmed';

export type UseVisitConfirmationOptions = {
  enabled: boolean;
};

/**
 * Detecta que la caja confirmó la visita mientras el cliente muestra su QR. La API no avisa que la
 * caja escaneó (la vista previa no consume el token), así que lo único que el cliente puede ver es la
 * visita ya creada: se consulta `GET /me/visits?limit=1` y una visita con otro `visitId` que el de la
 * primera respuesta es la confirmación.
 *
 * Solo lee: el sello lo suma el servidor al validar la visita, nunca el celular (RN-01).
 */
export function useVisitConfirmation({ enabled }: UseVisitConfirmationOptions) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();

  // `undefined`: la primera respuesta todavía no llegó. `null`: el cliente no tenía visitas.
  const [baseline, setBaseline] = useState<string | null | undefined>(undefined);
  const [confirmedVisit, setConfirmedVisit] = useState<CustomerVisitHistoryItem | null>(null);

  const query = useQuery({
    queryKey: visitConfirmationKeys.all,
    // Confirmada la visita no hace falta seguir preguntando.
    enabled: enabled && confirmedVisit === null,
    staleTime: 0,
    // Nada de caché al salir de la pantalla: la base es la de esta vez.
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
  if (query.data && baseline === undefined) {
    setBaseline(latest?.visitId ?? null);
  } else if (
    baseline !== undefined &&
    confirmedVisit === null &&
    latest !== null &&
    !latest.voided &&
    latest.visitId !== baseline
  ) {
    setConfirmedVisit(latest);
  }

  // Con la visita nueva, Mis sellos y el historial se piden de nuevo en vez de mostrar lo anterior.
  useEffect(() => {
    if (confirmedVisit === null) return;
    void queryClient.invalidateQueries({ queryKey: visitHistoryQueryKey });
    void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
  }, [confirmedVisit, queryClient]);

  const status: VisitConfirmationStatus =
    confirmedVisit !== null ? 'confirmed' : baseline === undefined ? 'checking' : 'waiting';

  return {
    status,
    visit: confirmedVisit,
    /** Consulta en el momento ("Actualizar"). */
    refetch: query.refetch,
    isFetching: query.isFetching,
    isError: query.isError,
  };
}
