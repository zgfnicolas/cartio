import type { CashierRedemptionDeliverResponse } from '@cartio/shared';
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  idempotencyKeys,
  merchantMembers,
  merchants,
  redemptions,
  rewards,
  stamps,
  users,
} from '../../db/schema/index.ts';
import { availableStampAt } from './redemptions-balance.repository.ts';

type CashierDb = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

export type CashierReplayKey = { userId: string; route: string; key: string };

const forReplay = ({ userId, route, key }: CashierReplayKey) =>
  and(
    eq(idempotencyKeys.userId, userId),
    eq(idempotencyKeys.route, route),
    eq(idempotencyKeys.key, key),
  );

function createCashierRedemptionTransaction(db: CashierDb) {
  return {
    async lockVerifiedStaff(staffId: string, options: { forUpdate?: boolean } = {}) {
      // RN-22, RN-23, RN-27: el miembro de caja debe seguir activo y con email verificado.
      const [staff] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, staffId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .for(options.forUpdate ? 'update' : 'share');
      return staff;
    },

    async lockActiveMerchantMember(merchantId: string, staffId: string) {
      // RN-24 y docs/roles.md: solo miembros vigentes de un comercio activo operan en caja.
      const [merchant] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
        .for('share');
      if (!merchant) return false;

      const [member] = await db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(
          and(
            eq(merchantMembers.merchantId, merchantId),
            eq(merchantMembers.userId, staffId),
            inArray(merchantMembers.role, ['owner', 'staff']),
          ),
        )
        .for('share');
      return member !== undefined;
    },

    async isMember(merchantId: string, userId: string) {
      // RN-08: ningún miembro puede recibir ni entregarse canjes en su propio comercio.
      const [member] = await db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.userId, userId)))
        .limit(1);
      return member !== undefined;
    },

    async expireMerchantPending(merchantId: string, now: Date) {
      // RN-07: el vencimiento se aplica al leer o escribir canjes.
      await db
        .update(redemptions)
        .set({ status: 'expired' })
        .where(
          and(
            eq(redemptions.merchantId, merchantId),
            eq(redemptions.status, 'pending'),
            lte(redemptions.expiresAt, now),
          ),
        );
    },

    async listPending(merchantId: string, limit: number) {
      // RN-07: lista de consulta en Modo caja; nunca selecciona ni devuelve el código de 6 dígitos.
      return db
        .select({
          id: redemptions.id,
          rewardId: rewards.id,
          rewardName: rewards.name,
          stampCost: redemptions.stampCost,
          customerName: users.name,
          createdAt: redemptions.createdAt,
          expiresAt: redemptions.expiresAt,
        })
        .from(redemptions)
        .innerJoin(rewards, eq(rewards.id, redemptions.rewardId))
        .innerJoin(users, eq(users.id, redemptions.customerId))
        .where(and(eq(redemptions.merchantId, merchantId), eq(redemptions.status, 'pending')))
        .orderBy(asc(redemptions.expiresAt), asc(redemptions.id))
        .limit(limit);
    },

    async findPendingByCode(merchantId: string, code: string) {
      const [row] = await db
        .select({
          id: redemptions.id,
          customerId: redemptions.customerId,
          customerName: users.name,
          rewardId: rewards.id,
          rewardName: rewards.name,
          stampCost: redemptions.stampCost,
          code: redemptions.code,
          expiresAt: redemptions.expiresAt,
        })
        .from(redemptions)
        .innerJoin(rewards, eq(rewards.id, redemptions.rewardId))
        .innerJoin(users, eq(users.id, redemptions.customerId))
        .where(
          and(
            eq(redemptions.merchantId, merchantId),
            eq(redemptions.code, code),
            eq(redemptions.status, 'pending'),
          ),
        )
        .limit(1);
      return row;
    },

    async lockPendingByCode(merchantId: string, code: string) {
      // Bloquea solo `redemptions` (sin join) para respetar el orden global users → merchants → redemptions → stamps.
      const [row] = await db
        .select({
          id: redemptions.id,
          customerId: redemptions.customerId,
          merchantId: redemptions.merchantId,
          rewardId: redemptions.rewardId,
          stampCost: redemptions.stampCost,
          code: redemptions.code,
          status: redemptions.status,
          expiresAt: redemptions.expiresAt,
        })
        .from(redemptions)
        .where(
          and(
            eq(redemptions.merchantId, merchantId),
            eq(redemptions.code, code),
            eq(redemptions.status, 'pending'),
          ),
        )
        .for('update');
      return row;
    },

    async findLatestByCode(merchantId: string, code: string) {
      const [row] = await db
        .select({ id: redemptions.id, status: redemptions.status })
        .from(redemptions)
        .where(and(eq(redemptions.merchantId, merchantId), eq(redemptions.code, code)))
        .orderBy(desc(redemptions.createdAt), desc(redemptions.id))
        .limit(1);
      return row;
    },

    async findDetails(redemptionId: string) {
      const [row] = await db
        .select({
          customerName: users.name,
          rewardName: rewards.name,
        })
        .from(redemptions)
        .innerJoin(rewards, eq(rewards.id, redemptions.rewardId))
        .innerJoin(users, eq(users.id, redemptions.customerId))
        .where(eq(redemptions.id, redemptionId))
        .limit(1);
      return row;
    },

    async markExpiredById(redemptionId: string) {
      // RN-07: confirma el paso a `expired` cuando vence por tiempo o falta de saldo al entregar.
      await db
        .update(redemptions)
        .set({ status: 'expired' })
        .where(and(eq(redemptions.id, redemptionId), eq(redemptions.status, 'pending')));
    },

    async lockExpiringStamps(customerId: string, merchantId: string, count: number, now: Date) {
      // RN-06, RN-09, RN-25: bloquea FOR UPDATE los N sellos vigentes que vencen antes en orden determinístico.
      return db
        .select({ id: stamps.id })
        .from(stamps)
        .where(
          and(
            eq(stamps.customerId, customerId),
            eq(stamps.merchantId, merchantId),
            availableStampAt(now),
          ),
        )
        .orderBy(asc(stamps.expiresAt), asc(stamps.createdAt), asc(stamps.id))
        .limit(count)
        .for('update');
    },

    async markDeliveredById(redemptionId: string, staffId: string, now: Date) {
      // RN-07: transición atómica pending → delivered solo si sigue vigente.
      const [updated] = await db
        .update(redemptions)
        .set({ status: 'delivered', deliveredBy: staffId, deliveredAt: now })
        .where(
          and(
            eq(redemptions.id, redemptionId),
            eq(redemptions.status, 'pending'),
            gt(redemptions.expiresAt, now),
          ),
        )
        .returning({ id: redemptions.id });
      return updated !== undefined;
    },

    async consumeStamps(stampIds: readonly string[], redemptionId: string) {
      // RN-09: marca como consumidos los sellos previamente bloqueados FOR UPDATE.
      if (stampIds.length === 0) return 0;
      const updated = await db
        .update(stamps)
        .set({ redemptionId })
        .where(
          and(
            inArray(stamps.id, [...stampIds]),
            isNull(stamps.redemptionId),
            isNull(stamps.voidedAt),
          ),
        )
        .returning({ id: stamps.id });
      return updated.length;
    },

    async findReplay(key: CashierReplayKey, cutoff: Date) {
      await db
        .delete(idempotencyKeys)
        .where(
          and(
            eq(idempotencyKeys.userId, key.userId),
            eq(idempotencyKeys.route, key.route),
            lte(idempotencyKeys.createdAt, cutoff),
          ),
        );
      const [entry] = await db
        .select({ requestHash: idempotencyKeys.requestHash, response: idempotencyKeys.response })
        .from(idempotencyKeys)
        .where(forReplay(key));
      return entry;
    },

    async saveReplay(
      key: CashierReplayKey,
      requestHash: string,
      response: CashierRedemptionDeliverResponse,
      createdAt: Date,
    ) {
      await db
        .insert(idempotencyKeys)
        .values({ ...key, requestHash, response, createdAt, httpStatus: 200 });
    },
  };
}

export type CashierRedemptionTransaction = ReturnType<typeof createCashierRedemptionTransaction>;

export function createCashierRedemptionRepository(db: Db) {
  return {
    transaction<T>(operation: (transaction: CashierRedemptionTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createCashierRedemptionTransaction(tx)));
    },
  };
}

export type CashierRedemptionRepository = ReturnType<typeof createCashierRedemptionRepository>;
