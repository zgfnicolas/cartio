'use client';

import { profileResponseSchema } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';

import { useSession, useSessionApiClient } from './session-provider';

export const currentUserQueryKey = ['me'] as const;

/**
 * Perfil de quien ingresó (`GET /me`). Solo se pide con sesión: sin ella la query queda en
 * `pending` sin ir a la red. El logout limpia la caché, así que no queda el perfil anterior.
 */
export function useCurrentUser() {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery({
    queryKey: currentUserQueryKey,
    queryFn: ({ signal }) =>
      client.get('/me', { auth: true, response: profileResponseSchema, signal }),
    enabled: status === 'authenticated',
  });
}
