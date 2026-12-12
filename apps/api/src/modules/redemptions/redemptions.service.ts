import { createHash, randomInt } from 'node:crypto';
import {
  redemptionResponseSchema,
  type CustomerRedemptionsListResponse,
  type CustomerRedemptionsQuery,
  type RedemptionResponse,
} from '@cartio/shared';
import { z } from 'zod';
import type {
  RedemptionCursor,
  RedemptionRecord,
  RedemptionReplayKey,
  RedemptionRepository,
  RedemptionTransaction,
} from './redemptions.repository.ts';
import {
  formatRedemptionCode,
  isRedemptionExpired,
  redemptionExpiresAt,
} from './redemptions.rules.ts';

type RedemptionFailure =
  | 'unauthenticated'
  | 'not_found'
  | 'invalid_cursor'
  | 'merchant_inactive'
  | 'reward_inactive'
  | 'member_cannot_redeem'
  | 'pending_redemption_exists'
  | 'insufficient_stamps'
  | 'redemption_expired'
  | 'redemption_already_delivered'
  | 'redemption_already_cancelled'
  | 'idempotency_conflict'
  | 'code_generation_failed';

export class RedemptionError extends Error {
  readonly reason: RedemptionFailure;

  constructor(reason: RedemptionFailure) {
    super(reason);
    this.reason = reason;
  }
}

type AuditEvent =
  | {
      event: 'redemption.requested';
      redemptionId: string;
      merchantId: string;
      customerId: string;
      rewardId: string;
      stampCost: number;
    }
  | {
      event: 'redemption.cancelled';
      redemptionId: string;
      merchantId: string;
      customerId: string;
    };

type Dependencies = {
  repository: RedemptionRepository;
  consumeRedemptionRequest: (customerId: string) => void;
  logger: { info(fields: AuditEvent, message: string): void };
  now?: () => Date;
  generateCode?: () => string;
};

const defaultGenerateCode = () => formatRedemptionCode(randomInt(0, 1_000_000));

const RETRY_WINDOW_MS = 86_400_000;
const MAX_CODE_ATTEMPTS = 20;
const REQUEST_ROUTE = 'POST /api/v1/me/redemptions';

const cursorSchema = z.strictObject({
  createdAt: z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith('0000-')),
  id: z.uuid(),
});

function decodeCursor(encoded: string): RedemptionCursor {
  try {
    const data = Buffer.from(encoded, 'base64url');
    if (data.toString('base64url') !== encoded) throw new RedemptionError('invalid_cursor');
    return cursorSchema.parse(JSON.parse(data.toString('utf8')));
  } catch {
    throw new RedemptionError('invalid_cursor');
  }
}

function toResponse(row: RedemptionRecord): RedemptionResponse {
  return {
    id: row.id,
    merchant: { id: row.merchantId, name: row.merchantName },
    reward: { id: row.rewardId, name: row.rewardName },
    stampCost: row.stampCost,
    code: row.code,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
  };
}

function pickUniqueCode(takenCodes: readonly string[], generateCode: () => string): string {
  const taken = new Set(takenCodes);
  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const candidate = generateCode();
    if (!taken.has(candidate)) return candidate;
  }
  throw new RedemptionError('code_generation_failed');
}

export function createRedemptionService({
  repository,
  consumeRedemptionRequest,
  logger,
  now = () => new Date(),
  generateCode = defaultGenerateCode,
}: Dependencies) {
  async function findReplay(
    tx: RedemptionTransaction,
    key: RedemptionReplayKey | undefined,
    hash: string,
  ) {
    if (!key) return undefined;
    const saved = await tx.findReplay(key, new Date(now().getTime() - RETRY_WINDOW_MS));
    if (!saved) return undefined;
    if (saved.requestHash !== hash) throw new RedemptionError('idempotency_conflict');
    return redemptionResponseSchema.parse(saved.response);
  }

  return {
    async request(
      customerId: string,
      rewardId: string,
      idempotencyKey: string | undefined,
    ): Promise<RedemptionResponse> {
      // RNF-08: 5 pedidos de canje por hora y por cliente, tras validar la entrada.
      consumeRedemptionRequest(customerId);

      const normalizedRewardId = rewardId.toLowerCase();
      const key =
        idempotencyKey === undefined
          ? undefined
          : { userId: customerId, route: REQUEST_ROUTE, key: idempotencyKey };
      const hash = createHash('sha256').update(normalizedRewardId).digest('hex');

      const result = await repository.transaction(async (tx) => {
        // RN-22, RN-23 y RN-27: el cliente debe seguir activo y verificado.
        // Con Idempotency-Key bloquea `users` FOR UPDATE para serializar reintentos del mismo
        // cliente incluso entre comercios distintos, respetando users → merchants → redemptions.
        if (!(await tx.lockVerifiedCustomer(customerId, { forUpdate: key !== undefined }))) {
          throw new RedemptionError('unauthenticated');
        }

        const replay = await findReplay(tx, key, hash);
        if (replay) return { redemption: replay, created: false as const };

        const initialReward = await tx.findReward(normalizedRewardId);
        if (!initialReward) throw new RedemptionError('not_found');

        // Orden global: users → merchants (FOR UPDATE) → rewards → redemptions → stamps.
        const merchant = await tx.lockMerchant(initialReward.merchantId);
        if (!merchant) throw new RedemptionError('not_found');

        // RN-24: un comercio desactivado no admite nuevos canjes.
        if (!merchant.active) throw new RedemptionError('merchant_inactive');

        // Re-lee la recompensa bajo el lock del comercio por si cambió o se desactivó.
        const reward = await tx.findReward(normalizedRewardId);
        if (!reward) throw new RedemptionError('not_found');
        // RN-26: una recompensa desactivada no admite nuevos canjes.
        if (!reward.active) throw new RedemptionError('reward_inactive');

        // RN-08: un miembro del comercio no puede pedir canjes en su propio comercio.
        if (await tx.isMember(merchant.id, customerId)) {
          throw new RedemptionError('member_cannot_redeem');
        }

        const at = now();
        // RN-07: vence pendientes expirados sin marcar en la misma transacción.
        await tx.expireCustomerMerchantPending(customerId, merchant.id, at);

        // RN-07: un solo canje pendiente por cliente y comercio.
        if (await tx.hasActivePending(customerId, merchant.id)) {
          throw new RedemptionError('pending_redemption_exists');
        }

        // RN-06 y RN-25: el saldo cuenta solo sellos vigentes, no canjeados y no anulados.
        const balance = await tx.countAvailableStamps(customerId, merchant.id, at);
        if (balance < reward.stampCost) {
          throw new RedemptionError('insufficient_stamps');
        }

        const takenCodes = await tx.listPendingCodes(merchant.id);
        const code = pickUniqueCode(takenCodes, generateCode);
        const expiresAt = redemptionExpiresAt(at);
        const saved = await tx.createPending({
          customerId,
          merchantId: merchant.id,
          rewardId: reward.id,
          stampCost: reward.stampCost,
          code,
          createdAt: at,
          expiresAt,
        });

        const redemption: RedemptionResponse = {
          id: saved.id,
          merchant: { id: merchant.id, name: merchant.name },
          reward: { id: reward.id, name: reward.name },
          stampCost: reward.stampCost,
          code,
          status: 'pending',
          createdAt: saved.createdAt.toISOString(),
          expiresAt: saved.expiresAt.toISOString(),
          deliveredAt: null,
          cancelledAt: null,
        };

        if (key) await tx.saveReplay(key, hash, redemption, at);
        return { redemption, created: true as const };
      });

      if (result.created) {
        // Auditoría post-commit sin exponer el código de 6 dígitos en los logs.
        logger.info(
          {
            event: 'redemption.requested',
            redemptionId: result.redemption.id,
            merchantId: result.redemption.merchant.id,
            customerId,
            rewardId: result.redemption.reward.id,
            stampCost: result.redemption.stampCost,
          },
          'El cliente pidió un canje',
        );
      }

      return result.redemption;
    },

    async listForCustomer(
      customerId: string,
      query: CustomerRedemptionsQuery,
    ): Promise<CustomerRedemptionsListResponse> {
      const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
      return repository.transaction(async (tx) => {
        // RN-07: el vencimiento se aplica al leer.
        await tx.expireCustomerPending(customerId, now());
        const rows = await tx.listForCustomer(
          customerId,
          {
            ...(query.merchantId ? { merchantId: query.merchantId.toLowerCase() } : {}),
            ...(query.status ? { status: query.status } : {}),
          },
          cursor,
          query.limit + 1,
        );
        const page = rows.slice(0, query.limit);
        const last = rows.length > query.limit ? page.at(-1) : undefined;
        return {
          items: page.map(toResponse),
          nextCursor: last
            ? Buffer.from(
                JSON.stringify({ createdAt: last.cursorCreatedAt, id: last.id }),
              ).toString('base64url')
            : null,
        };
      });
    },

    async getForCustomer(customerId: string, redemptionId: string): Promise<RedemptionResponse> {
      const normalizedId = redemptionId.toLowerCase();
      return repository.transaction(async (tx) => {
        // RN-07: el vencimiento se aplica al leer; BOLA protegido filtrando por customerId.
        await tx.markExpiredById(normalizedId, customerId, now());
        const row = await tx.findByIdForCustomer(normalizedId, customerId);
        if (!row) throw new RedemptionError('not_found');
        return toResponse(row);
      });
    },

    async cancel(customerId: string, redemptionId: string): Promise<RedemptionResponse> {
      const normalizedId = redemptionId.toLowerCase();
      const outcome = await repository.transaction(async (tx) => {
        // RN-22, RN-23 y RN-27: el cliente debe seguir activo y verificado.
        if (!(await tx.lockVerifiedCustomer(customerId))) {
          throw new RedemptionError('unauthenticated');
        }

        const locked = await tx.lockCustomerRedemption(normalizedId, customerId);
        if (!locked) throw new RedemptionError('not_found');

        if (locked.status === 'delivered') {
          throw new RedemptionError('redemption_already_delivered');
        }
        if (locked.status === 'cancelled') {
          throw new RedemptionError('redemption_already_cancelled');
        }
        if (locked.status === 'expired') {
          throw new RedemptionError('redemption_expired');
        }

        const at = now();
        // RN-07: si ya venció, se confirma la transición a `expired` antes de responder 409.
        if (isRedemptionExpired(locked.expiresAt, at)) {
          await tx.markExpiredById(locked.id, customerId, at);
          return { kind: 'expired' as const };
        }

        const cancelled = await tx.markCancelledById(locked.id, at);
        if (!cancelled) {
          throw new RedemptionError('redemption_expired');
        }

        const updated = await tx.findByIdForCustomer(locked.id, customerId);
        if (!updated) throw new RedemptionError('not_found');
        return { kind: 'cancelled' as const, redemption: toResponse(updated) };
      });

      if (outcome.kind === 'expired') {
        throw new RedemptionError('redemption_expired');
      }

      logger.info(
        {
          event: 'redemption.cancelled',
          redemptionId: outcome.redemption.id,
          merchantId: outcome.redemption.merchant.id,
          customerId,
        },
        'El cliente canceló un canje pendiente',
      );

      return outcome.redemption;
    },
  };
}

export type RedemptionService = ReturnType<typeof createRedemptionService>;
