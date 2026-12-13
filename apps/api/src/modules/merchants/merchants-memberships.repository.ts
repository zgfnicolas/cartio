import { asc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, merchants } from '../../db/schema/index.ts';

export function createMerchantMembershipsRepository(db: Pick<Db, 'select'>) {
  return {
    async listForUser(userId: string) {
      // RN-21 y RN-24: incluye solo membresías vigentes y permite avisar si el comercio se desactivó.
      return db
        .select({
          merchantId: merchants.id,
          name: merchants.name,
          role: merchantMembers.role,
          active: merchants.active,
        })
        .from(merchantMembers)
        .innerJoin(merchants, eq(merchantMembers.merchantId, merchants.id))
        .where(eq(merchantMembers.userId, userId))
        .orderBy(asc(merchants.name), asc(merchants.id));
    },
  };
}

export type MerchantMembershipsRepository = ReturnType<typeof createMerchantMembershipsRepository>;
