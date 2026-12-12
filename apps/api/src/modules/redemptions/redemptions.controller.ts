import {
  customerRedemptionsListResponseSchema,
  redemptionResponseSchema,
  type CreateRedemptionRequest,
  type CustomerRedemptionsQuery,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import { RedemptionError, type RedemptionService } from './redemptions.service.ts';

const redemptionProblems = {
  unauthenticated: [401, 'unauthenticated', 'Iniciá sesión para continuar'],
  not_found: [404, 'not_found', 'No encontramos este canje'],
  invalid_cursor: [400, 'invalid_cursor', 'El cursor de paginación no es válido'],
  merchant_inactive: [409, 'merchant_inactive', 'Este comercio está desactivado'],
  reward_inactive: [409, 'reward_inactive', 'Esta recompensa no está disponible'],
  member_cannot_redeem: [
    403,
    'member_cannot_redeem',
    'Un miembro no puede pedir canjes en su comercio',
  ],
  pending_redemption_exists: [
    409,
    'pending_redemption_exists',
    'Ya tenés un canje pendiente en este comercio',
  ],
  insufficient_stamps: [
    409,
    'insufficient_stamps',
    'No te alcanzan los sellos para esta recompensa',
  ],
  redemption_expired: [409, 'redemption_expired', 'Este canje ya venció'],
  redemption_already_delivered: [
    409,
    'redemption_already_delivered',
    'Este canje ya fue entregado',
  ],
  redemption_already_cancelled: [
    409,
    'redemption_already_cancelled',
    'Este canje ya fue cancelado',
  ],
  idempotency_conflict: [
    422,
    'idempotency_conflict',
    'La clave de idempotencia ya se usó con otros datos',
  ],
  code_generation_failed: [
    503,
    'service_unavailable',
    'No pudimos generar el código de canje. Probá de nuevo',
  ],
} as const;

function toApiError(error: unknown): never {
  if (error instanceof RedemptionError) {
    const [status, code, title] = redemptionProblems[error.reason];
    throw new ApiError(status, code, title);
  }
  throw error;
}

function toRequestApiError(error: unknown): never {
  if (error instanceof RedemptionError && error.reason === 'not_found') {
    throw new ApiError(404, 'not_found', 'No encontramos esta recompensa');
  }
  return toApiError(error);
}

function authenticated(userId: string | undefined): string {
  if (!userId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
  return userId;
}

export function createRedemptionController(service: RedemptionService) {
  return {
    async request(
      userId: string | undefined,
      input: CreateRedemptionRequest,
      idempotencyKey: string | undefined,
      res: Response,
    ) {
      const redemption = redemptionResponseSchema.parse(
        await service
          .request(authenticated(userId), input.rewardId, idempotencyKey)
          .catch(toRequestApiError),
      );
      res.location(`/api/v1/me/redemptions/${redemption.id}`).status(201).json(redemption);
    },

    async listForCustomer(
      userId: string | undefined,
      query: CustomerRedemptionsQuery,
      res: Response,
    ) {
      const page = customerRedemptionsListResponseSchema.parse(
        await service.listForCustomer(authenticated(userId), query).catch(toApiError),
      );
      res.status(200).json(page);
    },

    async getForCustomer(userId: string | undefined, redemptionId: string, res: Response) {
      const redemption = redemptionResponseSchema.parse(
        await service.getForCustomer(authenticated(userId), redemptionId).catch(toApiError),
      );
      res.status(200).json(redemption);
    },

    async cancel(userId: string | undefined, redemptionId: string, res: Response) {
      const redemption = redemptionResponseSchema.parse(
        await service.cancel(authenticated(userId), redemptionId).catch(toApiError),
      );
      res.status(200).json(redemption);
    },
  };
}
