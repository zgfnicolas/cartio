import {
  cashierPendingRedemptionsResponseSchema,
  cashierRedemptionDeliverResponseSchema,
  cashierRedemptionPreviewResponseSchema,
  type CashierRedemptionCodeRequest,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  CashierRedemptionError,
  type CashierRedemptionService,
} from './redemptions-cashier.service.ts';

const cashierProblems = {
  unauthenticated: [401, 'unauthenticated', 'Iniciá sesión para continuar'],
  merchant_not_found: [404, 'not_found', 'No encontramos este comercio'],
  redemption_code_invalid: [404, 'redemption_code_invalid', 'Código inválido o vencido'],
  member_cannot_redeem: [
    403,
    'member_cannot_redeem',
    'Un miembro no puede entregar ni recibir canjes en su propio comercio',
  ],
  redemption_expired: [409, 'redemption_expired', 'Código inválido o vencido'],
  redemption_already_delivered: [
    409,
    'redemption_already_delivered',
    'Este canje ya fue entregado',
  ],
  redemption_already_cancelled: [409, 'redemption_already_cancelled', 'Este canje fue cancelado'],
  insufficient_stamps: [
    409,
    'insufficient_stamps',
    'Al cliente ya no le alcanzan los sellos; el canje quedó vencido',
  ],
  idempotency_conflict: [
    422,
    'idempotency_conflict',
    'La clave de idempotencia ya se usó con otros datos',
  ],
} as const;

function toApiError(error: unknown): never {
  if (error instanceof CashierRedemptionError) {
    const [status, code, title] = cashierProblems[error.reason];
    throw new ApiError(status, code, title);
  }
  throw error;
}

function cashierContext(userId: string | undefined, merchantId: string | undefined) {
  if (!userId) throw new ApiError(...cashierProblems.unauthenticated);
  if (!merchantId) throw new ApiError(...cashierProblems.merchant_not_found);
  return { staffId: userId, merchantId: merchantId.toLowerCase() };
}

export function createCashierRedemptionController(service: CashierRedemptionService) {
  return {
    async listPending(userId: string | undefined, merchantId: string | undefined, res: Response) {
      const { staffId, merchantId: id } = cashierContext(userId, merchantId);
      const pending = cashierPendingRedemptionsResponseSchema.parse(
        await service.listPending(staffId, id).catch(toApiError),
      );
      res.status(200).json(pending);
    },

    async preview(
      userId: string | undefined,
      merchantId: string | undefined,
      input: CashierRedemptionCodeRequest,
      res: Response,
    ) {
      const { staffId, merchantId: id } = cashierContext(userId, merchantId);
      const found = cashierRedemptionPreviewResponseSchema.parse(
        await service.preview(staffId, id, input.code).catch(toApiError),
      );
      res.status(200).json(found);
    },

    async deliver(
      userId: string | undefined,
      merchantId: string | undefined,
      input: CashierRedemptionCodeRequest,
      idempotencyKey: string | undefined,
      res: Response,
    ) {
      const { staffId, merchantId: id } = cashierContext(userId, merchantId);
      const delivered = cashierRedemptionDeliverResponseSchema.parse(
        await service.deliver(staffId, id, input.code, idempotencyKey).catch(toApiError),
      );
      res.status(200).json(delivered);
    },
  };
}
