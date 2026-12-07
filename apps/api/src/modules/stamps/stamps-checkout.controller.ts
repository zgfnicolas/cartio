import {
  checkoutPreviewResponseSchema,
  checkoutVisitResponseSchema,
  customerQrResponseSchema,
  merchantQrResponseSchema,
  merchantQrStatusSchema,
  type MerchantQrScanRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { CheckoutError, type CheckoutService } from './stamps-checkout.service.ts';

const checkoutProblems = {
  unavailable: [503, 'checkout_unavailable', 'El servicio de QR no está disponible'],
  merchant_not_found: [404, 'not_found', 'No encontramos este comercio'],
  customer_forbidden: [403, 'forbidden', 'No tenés permiso para esta acción'],
  invalid_qr: [400, 'invalid_qr', 'El QR es inválido o venció'],
  qr_not_found: [404, 'not_found', 'No encontramos este QR del comercio'],
  inaccurate_location: [400, 'inaccurate_location', 'Activá la ubicación precisa'],
  outside_geofence: [403, 'outside_geofence', 'Acercate al mostrador para sumar el sello'],
  qr_used: [409, 'qr_used', 'Este QR ya se usó'],
  already_visited_today: [409, 'already_visited_today', 'Este cliente ya sumó el sello de hoy'],
  member_cannot_earn: [
    403,
    'member_cannot_earn',
    'Un miembro no puede sumar sellos en su comercio',
  ],
  idempotency_conflict: [
    422,
    'idempotency_conflict',
    'La clave de idempotencia ya se usó con otros datos',
  ],
} as const;

function toApiError(error: unknown): never {
  if (error instanceof CheckoutError) {
    const [status, code, title] = checkoutProblems[error.reason];
    throw new ApiError(status, code, title);
  }
  throw error;
}

function toScanApiError(error: unknown): never {
  if (error instanceof CheckoutError && error.reason === 'already_visited_today') {
    throw new ApiError(409, 'already_visited_today', 'Ya sumaste el sello de hoy');
  }
  return toApiError(error);
}

function authenticated(userId: string | undefined): string {
  if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
  return userId;
}

function checkoutContext(userId: string | undefined, merchantId: string | undefined) {
  const staffId = authenticated(userId);
  if (!merchantId) throw new ApiError(...checkoutProblems.merchant_not_found);
  return { staffId, merchantId: merchantId.toLowerCase() };
}

export function createCheckoutController(service: CheckoutService) {
  return {
    async issueMerchant(userId: string | undefined, merchantId: string | undefined, res: Response) {
      const result = await service
        .issueMerchant(checkoutContext(userId, merchantId))
        .catch(toApiError);
      res.status(201).json(merchantQrResponseSchema.parse(result));
    },

    async merchantStatus(
      userId: string | undefined,
      merchantId: string | undefined,
      jti: string,
      res: Response,
    ) {
      const result = await service
        .merchantStatus(checkoutContext(userId, merchantId), jti.toLowerCase())
        .catch(toApiError);
      res.status(200).json(merchantQrStatusSchema.parse(result));
    },

    async scanMerchant(
      userId: string | undefined,
      merchantId: string,
      body: MerchantQrScanRequest,
      key: string | undefined,
      res: Response,
    ) {
      const result = await service
        .scanMerchant(authenticated(userId), merchantId.toLowerCase(), body, key)
        .catch(toScanApiError);
      res.status(201).json(checkoutVisitResponseSchema.parse(result));
    },

    async issue(userId: string | undefined, res: Response) {
      const qr = await service.issue(authenticated(userId)).catch(toApiError);
      res.status(201).json(customerQrResponseSchema.parse(qr));
    },

    async preview(
      userId: string | undefined,
      merchantId: string | undefined,
      token: string,
      res: Response,
    ) {
      const preview = await service
        .preview(checkoutContext(userId, merchantId), token)
        .catch(toApiError);
      res.status(200).json(checkoutPreviewResponseSchema.parse(preview));
    },

    async confirm(
      userId: string | undefined,
      merchantId: string | undefined,
      token: string,
      idempotencyKey: string | undefined,
      res: Response,
    ) {
      const visit = await service
        .confirm(checkoutContext(userId, merchantId), token, idempotencyKey)
        .catch(toApiError);
      res.status(201).json(checkoutVisitResponseSchema.parse(visit));
    },
  };
}
