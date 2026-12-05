import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  assistantQueries,
  favorites,
  idempotencyKeys,
  merchantMembers,
  redemptions,
  reviewPhotos,
  reviews,
  sessions,
  stamps,
  users,
  verificationTokens,
} from '../../db/schema/index.ts';

export type DeactivationPhoto = {
  folder: 'avatars' | 'reviews';
  ownerId: string;
  reference: string;
};
type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

const activeCustomer = (userId: string) =>
  and(eq(users.id, userId), eq(users.role, 'customer'), isNull(users.deactivatedAt));

function selectCredentials(db: Pick<Db, 'select'>, userId: string) {
  return db
    .select({ passwordHash: users.passwordHash, photoPath: users.photoUrl })
    .from(users)
    .where(activeCustomer(userId));
}

function createDeactivationTransaction(db: TransactionDb) {
  return {
    async lockCustomer(userId: string) {
      const [user] = await selectCredentials(db, userId).for('update');
      return user;
    },

    async hasOwnership(userId: string) {
      // Las altas y transferencias deben bloquear primero el usuario y volver a comprobar que esté activo.
      const memberships = await db
        .select({ role: merchantMembers.role })
        .from(merchantMembers)
        .where(eq(merchantMembers.userId, userId))
        .for('update');
      return memberships.some(({ role }) => role === 'owner');
    },

    async anonymize(userId: string, now: Date) {
      await db
        .update(users)
        .set({
          email: `deleted-${userId}@invalid`,
          name: 'Usuario dado de baja',
          passwordHash: '!',
          photoUrl: null,
          preferences: {},
          deactivatedAt: now,
          updatedAt: now,
        })
        .where(eq(users.id, userId));
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
      await db.delete(verificationTokens).where(eq(verificationTokens.userId, userId));
    },

    async clearCustomerData(userId: string, now: Date) {
      await db
        .update(redemptions)
        .set({ status: 'cancelled', cancelledAt: now })
        .where(and(eq(redemptions.customerId, userId), eq(redemptions.status, 'pending')));
      // RN-23: se vence el saldo disponible sin modificar el historial. El esquema exige vencimiento posterior al alta.
      await db
        .update(stamps)
        .set({
          expiresAt: sql`greatest(${now.toISOString()}::timestamptz, ${stamps.createdAt} + interval '1 microsecond')`,
        })
        .where(
          and(
            eq(stamps.customerId, userId),
            isNull(stamps.redemptionId),
            isNull(stamps.voidedAt),
            gt(stamps.expiresAt, now),
          ),
        );
      await db.delete(favorites).where(eq(favorites.customerId, userId));
      await db.delete(assistantQueries).where(eq(assistantQueries.customerId, userId));
      await db.delete(idempotencyKeys).where(eq(idempotencyKeys.userId, userId));
      await db
        .delete(merchantMembers)
        .where(and(eq(merchantMembers.userId, userId), eq(merchantMembers.role, 'staff')));
    },

    async findReviewPhotos(userId: string): Promise<DeactivationPhoto[]> {
      const photos = await db
        .select({ ownerId: reviewPhotos.reviewId, reference: reviewPhotos.url })
        .from(reviewPhotos)
        .innerJoin(reviews, eq(reviewPhotos.reviewId, reviews.id))
        .where(eq(reviews.customerId, userId));
      return photos.map((photo) => ({ folder: 'reviews', ...photo }));
    },

    async deleteReviews(userId: string, now: Date): Promise<void> {
      await db
        .update(reviews)
        .set({ deletedAt: now })
        .where(and(eq(reviews.customerId, userId), isNull(reviews.deletedAt)));
      const ids = db.select({ id: reviews.id }).from(reviews).where(eq(reviews.customerId, userId));
      await db.delete(reviewPhotos).where(inArray(reviewPhotos.reviewId, ids));
    },
  };
}

export type DeactivationTransaction = ReturnType<typeof createDeactivationTransaction>;

export function createDeactivationRepository(db: Db) {
  return {
    async findCredentials(userId: string) {
      const [user] = await selectCredentials(db, userId);
      return user;
    },

    transaction<T>(operation: (transaction: DeactivationTransaction) => Promise<T>) {
      return db.transaction((transaction) => operation(createDeactivationTransaction(transaction)));
    },
  };
}

export type DeactivationRepository = ReturnType<typeof createDeactivationRepository>;
