'use client';

import {
  createRewardRequestSchema,
  managedRewardsResponseSchema,
  rewardResponseSchema,
  stampProgramResponseSchema,
  updateRewardRequestSchema,
  updateStampProgramRequestSchema,
  type CreateRewardRequest,
} from '@cartio/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';

export function useOwnerProgram(merchantId: string) {
  const client = useSessionApiClient();
  const cache = useQueryClient();
  const path = `/merchants/${encodeURIComponent(merchantId)}`;
  const rewardKey = ['owner-rewards', merchantId];
  const programKey = ['owner-stamp-program', merchantId];
  const rewards = useQuery({
    queryKey: rewardKey,
    queryFn: ({ signal }) =>
      client.get(`${path}/rewards`, { auth: true, response: managedRewardsResponseSchema, signal }),
  });
  const program = useQuery({
    queryKey: programKey,
    queryFn: ({ signal }) =>
      client.get(`${path}/stamp-program`, {
        auth: true,
        response: stampProgramResponseSchema,
        signal,
      }),
  });
  const saveReward = useMutation({
    mutationFn: ({ fields, id }: { fields: CreateRewardRequest; id?: string }) => {
      if (!id)
        return client.post(`${path}/rewards`, {
          auth: true,
          body: fields,
          request: createRewardRequestSchema,
          response: rewardResponseSchema,
        });
      const { name, stampCost, active } = fields;
      return client.patch(`${path}/rewards/${id}`, {
        auth: true,
        body: { name, stampCost, active },
        request: updateRewardRequestSchema,
        response: rewardResponseSchema,
      });
    },
    onSuccess: () => cache.invalidateQueries({ queryKey: rewardKey }),
  });
  const saveExpiration = useMutation({
    onMutate: () => cache.cancelQueries({ queryKey: programKey }),
    mutationFn: (expirationDays: number) =>
      client.put(`${path}/stamp-program`, {
        auth: true,
        body: { expirationDays },
        request: updateStampProgramRequestSchema,
        response: stampProgramResponseSchema,
      }),
    onSuccess: (data) => cache.setQueryData(programKey, data),
  });
  return { rewards, program, saveReward, saveExpiration };
}
