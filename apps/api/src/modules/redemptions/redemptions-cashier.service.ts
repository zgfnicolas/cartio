import { createHash } from 'node:crypto';
import {
  cashierRedemptionDeliverResponseSchema,
  type CashierPendingRedemptionsResponse,
  type CashierRedemptionDeliverResponse,
  type CashierRedemptionPreviewResponse,
} from '@cartio/shared';
import type {
  CashierRedemptionRepository,
  CashierRedemptionTransaction,
  CashierReplayKey,
} from './redemptions-cashier.repository.ts';
import { customerFirstName, isRedemptionExpired } from './redemptions.rules.ts';

type CashierRedemptionFailure =
  | 'unauthenticated'
  | 'merchant_not_found'
  | 'redemption_code_invalid'
  | 'member_cannot_redeem'
  | 'redemption_expired'
  | 'redemption_already_delivered'
  | 'redemption_already_cancelled'
  | 'insufficient_stamps'
  | 'idempotency_conflict';

export class CashierRedemptionError extends Error {
  readonly reason: CashierRedemptionFailure;

  constructor(reason: CashierRedemptionFailure) {
    super(reason);
    this.reason = reason;
  }
}

type AuditEvent = {
  event: 'redemption.delivered';
  redemptionId: string;
  merchantId: string;
  customerId: string;
  rewardId: string;
  staffId: string;
  stampCost: number;
};

type Dependencies = {
  repository: CashierRedemptionRepository;
  logger: { info(fields: AuditEvent, message: string): void };
  now?: () => Date;
};

const RETRY_WINDOW_MS = 86_400_000;
const MAX_PENDING_LIST_ITEMS = 50;

export function createCashierRedemptionService({
  repository,
  logger,
  now = () => new Date(),
}: Dependencies) {
  async function findReplay(
    tx: CashierRedemptionTransaction,
    key: CashierReplayKey | undefined,
    hash: string,
  ) {
    if (!key) return undefined;
    const saved = await tx.findReplay(key, new Date(now().getTime() - RETRY_WINDOW_MS));
    if (!saved) return undefined;
    if (saved.requestHash !== hash) throw new CashierRedemptionError('idempotency_conflict');
    return cashierRedemptionDeliverResponseSchema.parse(saved.response);
  }

  return {
    async listPending(
      staffId: string,
      merchantId: string,
    ): Promise<CashierPendingRedemptionsResponse> {
      const normalizedMerchantId = merchantId.toLowerCase();
      return repository.transaction(async (tx) => {
        if (!(await tx.lockVerifiedStaff(staffId))) {
          throw new CashierRedemptionError('unauthenticated');
        }
        if (!(await tx.lockActiveMerchantMember(normalizedMerchantId, staffId))) {
          throw new CashierRedemptionError('merchant_not_found');
        }

        // RN-07: aplica vencimiento al leer pendientes en Modo caja.
        await tx.expireMerchantPending(normalizedMerchantId, now());
        const rows = await tx.listPending(normalizedMerchantId, MAX_PENDING_LIST_ITEMS);
        return {
          items: rows.map((row) => ({
            id: row.id,
            reward: { id: row.rewardId, name: row.rewardName },
            stampCost: row.stampCost,
            customerFirstName: customerFirstName(row.customerName),
            createdAt: row.createdAt.toISOString(),
            expiresAt: row.expiresAt.toISOString(),
          })),
        };
      });
    },

    async preview(
      staffId: string,
      merchantId: string,
      code: string,
    ): Promise<CashierRedemptionPreviewResponse> {
      const normalizedMerchantId = merchantId.toLowerCase();
      const outcome = await repository.transaction(async (tx) => {
        if (!(await tx.lockVerifiedStaff(staffId))) {
          throw new CashierRedemptionError('unauthenticated');
        }
        if (!(await tx.lockActiveMerchantMember(normalizedMerchantId, staffId))) {
          throw new CashierRedemptionError('merchant_not_found');
        }

        // RN-07: vence expirados del comercio y confirma ese cambio antes de responder 404/403.
        await tx.expireMerchantPending(normalizedMerchantId, now());
        const pending = await tx.findPendingByCode(normalizedMerchantId, code);
        if (!pending) {
          return { kind: 'not_found' as const };
        }

        // RN-08: un miembro no puede entregarse ni recibir canjes en su propio comercio.
        if (
          pending.customerId === staffId ||
          (await tx.isMember(normalizedMerchantId, pending.customerId))
        ) {
          return { kind: 'member_cannot_redeem' as const };
        }

        return {
          kind: 'found' as const,
          preview: {
            id: pending.id,
            code: pending.code,
            reward: { id: pending.rewardId, name: pending.rewardName },
            stampCost: pending.stampCost,
            customerFirstName: customerFirstName(pending.customerName),
            expiresAt: pending.expiresAt.toISOString(),
          },
        };
      });

      if (outcome.kind === 'not_found') {
        throw new CashierRedemptionError('redemption_code_invalid');
      }
      if (outcome.kind === 'member_cannot_redeem') {
        throw new CashierRedemptionError('member_cannot_redeem');
      }
      return outcome.preview;
    },

    async deliver(
      staffId: string,
      merchantId: string,
      code: string,
      idempotencyKey: string | undefined,
    ): Promise<CashierRedemptionDeliverResponse> {
      const normalizedMerchantId = merchantId.toLowerCase();
      const key =
        idempotencyKey === undefined
          ? undefined
          : {
              userId: staffId,
              route: `POST /api/v1/merchants/${normalizedMerchantId}/redemptions/deliver`,
              key: idempotencyKey,
            };
      const hash = createHash('sha256').update(code).digest('hex');

      const outcome = await repository.transaction(async (tx) => {
        // Orden global: users → merchants → merchant_members → redemptions → stamps.
        // Con Idempotency-Key toma FOR UPDATE en users para serializar reintentos del empleado.
        if (!(await tx.lockVerifiedStaff(staffId, { forUpdate: key !== undefined }))) {
          throw new CashierRedemptionError('unauthenticated');
        }
        if (!(await tx.lockActiveMerchantMember(normalizedMerchantId, staffId))) {
          throw new CashierRedemptionError('merchant_not_found');
        }

        const replay = await findReplay(tx, key, hash);
        if (replay) return { kind: 'replay' as const, response: replay };

        const pending = await tx.lockPendingByCode(normalizedMerchantId, code);
        if (!pending) {
          const latest = await tx.findLatestByCode(normalizedMerchantId, code);
          if (!latest) throw new CashierRedemptionError('redemption_code_invalid');
          if (latest.status === 'delivered') {
            throw new CashierRedemptionError('redemption_already_delivered');
          }
          if (latest.status === 'cancelled') {
            throw new CashierRedemptionError('redemption_already_cancelled');
          }
          throw new CashierRedemptionError('redemption_expired');
        }

        const at = now();
        // RN-07: si ya pasó el vencimiento, se confirma `expired` en la base antes de responder 409.
        if (isRedemptionExpired(pending.expiresAt, at)) {
          await tx.markExpiredById(pending.id);
          return { kind: 'expired' as const };
        }

        // RN-08: nadie se entrega un canje a sí mismo ni a otro miembro del comercio.
        if (
          pending.customerId === staffId ||
          (await tx.isMember(normalizedMerchantId, pending.customerId))
        ) {
          throw new CashierRedemptionError('member_cannot_redeem');
        }

        // RN-09: bloquea FOR UPDATE los N sellos válidos que vencen antes.
        const lockedStamps = await tx.lockExpiringStamps(
          pending.customerId,
          normalizedMerchantId,
          pending.stampCost,
          at,
        );
        // RN-07 punto 6: si el saldo ya no alcanza, el canje queda vencido (commit) y responde 409.
        if (lockedStamps.length < pending.stampCost) {
          await tx.markExpiredById(pending.id);
          return { kind: 'insufficient_stamps' as const };
        }

        // RN-07 punto 5: transición atómica pending → delivered.
        const delivered = await tx.markDeliveredById(pending.id, staffId, at);
        if (!delivered) {
          return { kind: 'expired' as const };
        }

        const consumed = await tx.consumeStamps(
          lockedStamps.map((stamp) => stamp.id),
          pending.id,
        );
        if (consumed !== pending.stampCost) {
          throw new Error('La cantidad de sellos descontados no coincide con el costo del canje');
        }

        const details = await tx.findDetails(pending.id);
        if (!details) throw new Error('No se encontraron los datos del canje entregado');

        const response: CashierRedemptionDeliverResponse = {
          id: pending.id,
          merchantId: normalizedMerchantId,
          reward: { id: pending.rewardId, name: details.rewardName },
          stampCost: pending.stampCost,
          customerFirstName: customerFirstName(details.customerName),
          status: 'delivered',
          deliveredAt: at.toISOString(),
          deliveredBy: staffId,
          consumedStamps: consumed,
        };

        if (key) await tx.saveReplay(key, hash, response, at);
        return { kind: 'delivered' as const, response, customerId: pending.customerId };
      });

      if (outcome.kind === 'expired') {
        throw new CashierRedemptionError('redemption_expired');
      }
      if (outcome.kind === 'insufficient_stamps') {
        throw new CashierRedemptionError('insufficient_stamps');
      }

      if (outcome.kind === 'delivered') {
        // Auditoría post-commit solo con IDs y costo, sin exponer el código de 6 dígitos.
        logger.info(
          {
            event: 'redemption.delivered',
            redemptionId: outcome.response.id,
            merchantId: outcome.response.merchantId,
            customerId: outcome.customerId,
            rewardId: outcome.response.reward.id,
            staffId,
            stampCost: outcome.response.stampCost,
          },
          'Se entregó un canje en caja',
        );
      }

      return outcome.response;
    },
  };
}

export type CashierRedemptionService = ReturnType<typeof createCashierRedemptionService>;
