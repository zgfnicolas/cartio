'use client';

import {
  checkoutVisitResponseSchema,
  merchantQrScanRequestSchema,
  type CheckoutVisitResponse,
  type MerchantQrScanRequest,
} from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';

import { useSessionApiClient } from '../auth/session-provider';

export type ScanMerchantQrVariables = {
  merchantId: string;
  body: MerchantQrScanRequest;
  idempotencyKey: string;
  signal?: AbortSignal;
};

// RN-01: solo el servidor valida el QR y suma el sello al confirmar la visita.
export function useScanMerchantQr() {
  const client = useSessionApiClient();

  return useMutation<CheckoutVisitResponse, Error, ScanMerchantQrVariables>({
    mutationFn: ({ merchantId, body, idempotencyKey, signal }) =>
      client.post(`/merchants/${encodeURIComponent(merchantId)}/visits/scan`, {
        auth: true,
        idempotencyKey,
        ...(signal ? { signal } : {}),
        request: merchantQrScanRequestSchema,
        body,
        response: checkoutVisitResponseSchema,
      }),
  });
}
