'use client';

import {
  checkoutPreviewResponseSchema,
  checkoutQrRequestSchema,
  checkoutVisitResponseSchema,
} from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { useSessionApiClient } from '@/lib/auth/session-provider';

type CheckoutInput = { token: string; signal: AbortSignal };
type ConfirmInput = CheckoutInput & { idempotencyKey: string };

export function useCashierCheckout(merchantId: string) {
  const client = useSessionApiClient();
  const visitsPath = `/merchants/${encodeURIComponent(merchantId)}/visits`;
  const preview = useMutation({
    gcTime: 0,
    networkMode: 'always',
    mutationFn: ({ token, signal }: CheckoutInput) =>
      client.post(`${visitsPath}/preview`, {
        auth: true,
        body: { token },
        request: checkoutQrRequestSchema,
        response: checkoutPreviewResponseSchema,
        signal,
      }),
  });
  const confirm = useMutation({
    gcTime: 0,
    networkMode: 'always',
    mutationFn: ({ token, signal, idempotencyKey }: ConfirmInput) =>
      client.post(visitsPath, {
        auth: true,
        body: { token },
        request: checkoutQrRequestSchema,
        response: checkoutVisitResponseSchema,
        idempotencyKey,
        signal,
      }),
  });
  return { preview, confirm };
}
