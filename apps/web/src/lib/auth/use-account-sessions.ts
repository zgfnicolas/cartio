'use client';

import { userSessionListResponseSchema } from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

export const accountSessionsQueryKey = ['me', 'sessions'] as const;

/** Las sesiones propias (#382). Siempre frescas: otra pestaña u otro dispositivo las cambian. */
export function useAccountSessions() {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery({
    queryKey: accountSessionsQueryKey,
    queryFn: ({ signal }) =>
      client.get('/me/sessions', {
        auth: true,
        response: userSessionListResponseSchema,
        signal,
      }),
    enabled: status === 'authenticated',
    staleTime: 0,
  });
}

/**
 * Cierra otra sesión por su id o, con `'others'`, todas menos la actual. La actual se cierra con
 * `logout`, que además limpia este navegador. La lista se vuelve a pedir también si falla: un 404
 * es que esa sesión ya estaba cerrada.
 */
export function useRevokeSessions() {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (target: { sessionId: string } | 'others') =>
      target === 'others'
        ? client.post('/me/sessions/revoke-others', { auth: true })
        : client.delete(`/me/sessions/${encodeURIComponent(target.sessionId)}`, { auth: true }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: accountSessionsQueryKey }),
  });
}
