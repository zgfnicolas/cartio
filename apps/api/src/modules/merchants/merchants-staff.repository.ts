import { and, eq, isNotNull, isNull, or } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, users } from '../../db/schema/index.ts';
import { lockActiveOwnedMerchant, lockOwnedMerchant } from './merchants.repository.ts';

const staffColumns = { userId: users.id, name: users.name, email: users.email };
const staffOf = (merchantId: string) =>
  and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.role, 'staff'));

function createStaffTransaction(db: Pick<Db, 'select' | 'insert' | 'delete'>) {
  return {
    lockOwnedMerchant: (ownerId: string, merchantId: string) =>
      lockOwnedMerchant(db, ownerId, merchantId),

    async lockOwnerAndCandidate(ownerId: string, merchantId: string, email: string) {
      // Los usuarios se bloquean por ID antes del comercio, también si dos dueños se agregan entre sí.
      const eligibleUsers = await db
        .select(staffColumns)
        .from(users)
        .where(
          and(
            or(eq(users.id, ownerId), eq(users.email, email)),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            isNotNull(users.emailVerifiedAt),
          ),
        )
        .orderBy(users.id)
        .for('share');

      if (
        !eligibleUsers.some(({ userId }) => userId === ownerId) ||
        !(await lockActiveOwnedMerchant(db, ownerId, merchantId))
      ) {
        return undefined;
      }

      return { candidate: eligibleUsers.find((user) => user.email === email) };
    },

    async addStaff(merchantId: string, userId: string) {
      const [member] = await db
        .insert(merchantMembers)
        .values({ merchantId, userId, role: 'staff' })
        .onConflictDoNothing({ target: [merchantMembers.userId, merchantMembers.merchantId] })
        .returning({ userId: merchantMembers.userId });
      return member;
    },

    listStaff(merchantId: string) {
      return db
        .select(staffColumns)
        .from(merchantMembers)
        .innerJoin(users, eq(merchantMembers.userId, users.id))
        .where(staffOf(merchantId))
        .orderBy(users.name, users.id);
    },

    async removeStaff(merchantId: string, userId: string) {
      const [member] = await db
        .delete(merchantMembers)
        .where(and(staffOf(merchantId), eq(merchantMembers.userId, userId)))
        .returning({ userId: merchantMembers.userId });
      return member;
    },
  };
}

export type MerchantStaffTransaction = ReturnType<typeof createStaffTransaction>;

export function createMerchantStaffRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: MerchantStaffTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createStaffTransaction(tx)));
    },
  };
}

export type MerchantStaffRepository = ReturnType<typeof createMerchantStaffRepository>;
