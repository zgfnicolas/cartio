'use client';

import { merchantMembershipsResponseSchema } from '@cartio/shared';
import { useQuery } from '@tanstack/react-query';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';

export function useMerchantMemberships(enabled: boolean) {
  const { status } = useSession();
  const client = useSessionApiClient();
  return useQuery({
    queryKey: ['me', 'merchant-memberships'],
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
