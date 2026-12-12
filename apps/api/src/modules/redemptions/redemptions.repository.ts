import type { CustomerRedemptionsQuery, RedemptionResponse } from '@cartio/shared';
import { and, desc, eq, gt, isNotNull, isNull, lte, sql } from 'drizzle-orm';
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

type RedemptionDb = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

export type RedemptionReplayKey = { userId: string; route: string; key: string };
export type RedemptionCursor = { createdAt: string; id: string };

export type RedemptionRecord = {
  id: string;
  merchantId: string;
  merchantName: string;
  rewardId: string;
  rewardName: string;
  stampCost: number;
  code: string;
  status: typeof redemptions.$inferSelect.status;
  createdAt: Date;
  cursorCreatedAt: string;
  expiresAt: Date;
  deliveredAt: Date | null;
  cancelledAt: Date | null;
};

const forReplay = ({ userId, route, key }: RedemptionReplayKey) =>
  and(
    eq(idempotencyKeys.userId, userId),
    eq(idempotencyKeys.route, route),
    eq(idempotencyKeys.key, key),
  );

const redemptionProjection = {
  id: redemptions.id,
  merchantId: merchants.id,
  merchantName: merchants.name,
  rewardId: rewards.id,
  rewardName: rewards.name,
  stampCost: redemptions.stampCost,
  code: redemptions.code,
  status: redemptions.status,
  createdAt: redemptions.createdAt,
  // Date pierde los microsegundos de PostgreSQL. El cursor usa el valor completo.
  cursorCreatedAt: sql<string>`to_char(${redemptions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
  expiresAt: redemptions.expiresAt,
  deliveredAt: redemptions.deliveredAt,
  cancelledAt: redemptions.cancelledAt,
};

function createRedemptionTransaction(db: RedemptionDb) {
  return {
    async lockVerifiedCustomer(customerId: string, options: { forUpdate?: boolean } = {}) {
      // RN-22, RN-23, RN-27: el cliente debe seguir activo y con email verificado.
      const [customer] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, customerId),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .for(options.forUpdate ? 'update' : 'share');
      return customer;
    },

    async findReward(rewardId: string) {
      const [reward] = await db
        .select({
          id: rewards.id,
          merchantId: rewards.merchantId,
          name: rewards.name,
          stampCost: rewards.stampCost,
          active: rewards.active,
        })
        .from(rewards)
        .where(eq(rewards.id, rewardId));
      return reward;
    },

    async lockMerchant(merchantId: string) {
      const [merchant] = await db
        .select({ id: merchants.id, name: merchants.name, active: merchants.active })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .for('update');
      return merchant;
    },

    async isMember(merchantId: string, userId: string) {
      const [member] = await db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.userId, userId)))
        .limit(1);
      return member !== undefined;
    },

    async expireCustomerMerchantPending(customerId: string, merchantId: string, now: Date) {
      // RN-07: vence pendientes expirados sin marcar antes de comprobar el límite de uno por comercio.
      await db
        .update(redemptions)
        .set({ status: 'expired' })
        .where(
          and(
            eq(redemptions.customerId, customerId),
            eq(redemptions.merchantId, merchantId),
            eq(redemptions.status, 'pending'),
            lte(redemptions.expiresAt, now),
          ),
        );
    },

    async hasActivePending(customerId: string, merchantId: string) {
      const [existing] = await db
        .select({ id: redemptions.id })
        .from(redemptions)
        .where(
          and(
            eq(redemptions.customerId, customerId),
            eq(redemptions.merchantId, merchantId),
            eq(redemptions.status, 'pending'),
          ),
        )
        .limit(1);
      return existing !== undefined;
    },

    async countAvailableStamps(customerId: string, merchantId: string, now: Date) {
      const [row] = await db
        .select({ balance: sql<number>`count(*)::int` })
        .from(stamps)
        .where(
          and(
            eq(stamps.customerId, customerId),
            eq(stamps.merchantId, merchantId),
            availableStampAt(now),
          ),
        );
      return row?.balance ?? 0;
    },

    async listPendingCodes(merchantId: string) {
      const rows = await db
        .select({ code: redemptions.code })
        .from(redemptions)
        .where(and(eq(redemptions.merchantId, merchantId), eq(redemptions.status, 'pending')));
      return rows.map((row) => row.code);
    },

    async createPending(values: {
      customerId: string;
      merchantId: string;
      rewardId: string;
      stampCost: number;
      code: string;
      createdAt: Date;
      expiresAt: Date;
    }) {
      const [created] = await db
        .insert(redemptions)
        .values({ ...values, status: 'pending' })
        .returning({
          id: redemptions.id,
          createdAt: redemptions.createdAt,
          expiresAt: redemptions.expiresAt,
        });
      if (!created) throw new Error('No se pudo guardar el canje');
      return created;
    },

    async findReplay(key: RedemptionReplayKey, cutoff: Date) {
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
      key: RedemptionReplayKey,
      requestHash: string,
      response: RedemptionResponse,
      createdAt: Date,
    ) {
      await db
        .insert(idempotencyKeys)
        .values({ ...key, requestHash, response, createdAt, httpStatus: 201 });
    },

    async lockCustomerRedemption(redemptionId: string, customerId: string) {
      const [row] = await db
        .select({
          id: redemptions.id,
          merchantId: redemptions.merchantId,
          rewardId: redemptions.rewardId,
          stampCost: redemptions.stampCost,
          code: redemptions.code,
          status: redemptions.status,
          createdAt: redemptions.createdAt,
          expiresAt: redemptions.expiresAt,
          deliveredAt: redemptions.deliveredAt,
          cancelledAt: redemptions.cancelledAt,
        })
        .from(redemptions)
        .where(and(eq(redemptions.id, redemptionId), eq(redemptions.customerId, customerId)))
        .for('update');
      return row;
    },

    async markExpiredById(redemptionId: string, customerId: string, now: Date) {
      // RN-07: el vencimiento se aplica al leer o escribir; filtra por customerId (BOLA).
      await db
        .update(redemptions)
        .set({ status: 'expired' })
        .where(
          and(
            eq(redemptions.id, redemptionId),
            eq(redemptions.customerId, customerId),
            eq(redemptions.status, 'pending'),
            lte(redemptions.expiresAt, now),
          ),
        );
    },

    async markCancelledById(redemptionId: string, now: Date) {
      // RN-07: transición atómica pending → cancelled solo mientras sigue vigente.
      const [updated] = await db
        .update(redemptions)
        .set({ status: 'cancelled', cancelledAt: now })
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

    async findByIdForCustomer(
      redemptionId: string,
      customerId: string,
    ): Promise<RedemptionRecord | undefined> {
      const [row] = await db
        .select(redemptionProjection)
        .from(redemptions)
        .innerJoin(merchants, eq(merchants.id, redemptions.merchantId))
        .innerJoin(rewards, eq(rewards.id, redemptions.rewardId))
        .where(and(eq(redemptions.id, redemptionId), eq(redemptions.customerId, customerId)));
      return row;
    },

    async expireCustomerPending(customerId: string, now: Date) {
      // RN-07: vence los canjes pendientes expirados del cliente antes de listar.
      await db
        .update(redemptions)
        .set({ status: 'expired' })
        .where(
          and(
            eq(redemptions.customerId, customerId),
            eq(redemptions.status, 'pending'),
            lte(redemptions.expiresAt, now),
          ),
        );
    },

    async listForCustomer(
      customerId: string,
      filters: Pick<CustomerRedemptionsQuery, 'merchantId' | 'status'>,
      cursor: RedemptionCursor | undefined,
      limit: number,
    ): Promise<RedemptionRecord[]> {
      const afterCursor = cursor
        ? sql`(${redemptions.createdAt}, ${redemptions.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`
        : undefined;
      return db
        .select(redemptionProjection)
        .from(redemptions)
        .innerJoin(merchants, eq(merchants.id, redemptions.merchantId))
        .innerJoin(rewards, eq(rewards.id, redemptions.rewardId))
        .where(
          and(
            eq(redemptions.customerId, customerId),
            filters.merchantId ? eq(redemptions.merchantId, filters.merchantId) : undefined,
            filters.status ? eq(redemptions.status, filters.status) : undefined,
            afterCursor,
          ),
        )
        .orderBy(desc(redemptions.createdAt), desc(redemptions.id))
        .limit(limit);
    },
  };
}

export type RedemptionTransaction = ReturnType<typeof createRedemptionTransaction>;

export function createRedemptionRepository(db: Db) {
  return {
    transaction<T>(operation: (transaction: RedemptionTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createRedemptionTransaction(tx)));
    },
  };
}

export type RedemptionRepository = ReturnType<typeof createRedemptionRepository>;
