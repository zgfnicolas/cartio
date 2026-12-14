import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, merchants, stamps, visits } from '../../db/schema/index.ts';
import { lockVerifiedCustomers } from './stamps-checkout.repository.ts';

type WriteDb = Pick<Db, 'select' | 'update'>;

export function createVisitVoidTransaction(db: WriteDb) {
  return {
    async lockVerifiedOwner(ownerId: string) {
      const [owner] = await lockVerifiedCustomers(db, [ownerId]);
      return owner !== undefined;
    },

    async lockVisit(merchantId: string, visitId: string) {
      const [visit] = await db
        .select({ createdAt: visits.createdAt, voided: visits.voided })
        .from(visits)
        .where(and(eq(visits.id, visitId), eq(visits.merchantId, merchantId)))
        .for('update');
      return visit;
    },

    async lockOwnedMerchant(ownerId: string, merchantId: string) {
      const [merchant] = await db
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
        .for('share');
      if (!merchant) return false;

      const [owner] = await db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(
          and(
            eq(merchantMembers.merchantId, merchantId),
            eq(merchantMembers.userId, ownerId),
            eq(merchantMembers.role, 'owner'),
          ),
        )
        .for('share');
      return owner !== undefined;
    },

    async lockStamp(visitId: string) {
      const [stamp] = await db
        .select({ id: stamps.id, redemptionId: stamps.redemptionId, voidedAt: stamps.voidedAt })
        .from(stamps)
        .where(eq(stamps.visitId, visitId))
        .for('update');
      return stamp;
    },

    async voidStamp(stampId: string, at: Date) {
      const [stamp] = await db
        .update(stamps)
        .set({ voidedAt: at })
        .where(and(eq(stamps.id, stampId), isNull(stamps.redemptionId), isNull(stamps.voidedAt)))
        .returning({ id: stamps.id });
      return stamp !== undefined;
    },

    async voidVisit(visitId: string, ownerId: string, reason: string, at: Date) {
      const [visit] = await db
        .update(visits)
        .set({ voided: true, voidedBy: ownerId, voidReason: reason, voidedAt: at })
        .where(and(eq(visits.id, visitId), eq(visits.voided, false)))
        .returning({ id: visits.id });
      return visit !== undefined;
    },
  };
}

export type VisitVoidTransaction = ReturnType<typeof createVisitVoidTransaction>;
