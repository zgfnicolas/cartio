'use client';

import { merchantMembershipsResponseSchema } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

export const merchantMembershipsKey = ['me', 'merchant-memberships'] as const;

export function useMerchantMemberships(enabled: boolean) {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery({
    queryKey: merchantMembershipsKey,
    queryFn: ({ signal }) =>
      client.get('/me/merchant-memberships', {
        auth: true,
        response: merchantMembershipsResponseSchema,
        signal,
      }),
    enabled: enabled && status === 'authenticated',
    staleTime: 0,
  });
}
