'use client';

import {
  addMerchantStaffRequestSchema,
  merchantStaffListResponseSchema,
  merchantStaffMemberSchema,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';

export function useMerchantStaff(merchantId: string, enabled = true) {
  const client = useSessionApiClient();
  const queryClient = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}/staff`;
  const queryKey = ['merchant-staff', merchantId];
  // Cada intento cambia la lista o las búsquedas que quedan (RNF-08), también si falla.
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const list = useQuery({
    queryKey,
    enabled,
    queryFn: ({ signal }) =>
      client.get(path, { auth: true, response: merchantStaffListResponseSchema, signal }),
  });
  const add = useMutation({
    mutationFn: (email: string) =>
      client.post(path, {
        auth: true,
        request: addMerchantStaffRequestSchema,
        response: merchantStaffMemberSchema,
        body: { email },
      }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (userId: string) =>
      client.delete(`${path}/${encodeURIComponent(userId)}`, { auth: true }),
    onSettled: refresh,
  });

  return { list, add, remove };
}
