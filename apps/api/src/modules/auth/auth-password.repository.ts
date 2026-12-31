import { and, eq, gt, isNull, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users, verificationTokens } from '../../db/schema/index.ts';

const activeUser = (userId: string) => and(eq(users.id, userId), isNull(users.deactivatedAt));

function createPasswordTransaction(db: Pick<Db, 'select' | 'update'>) {
  return {
    // Mismo orden de bloqueo que el refresh: primero el usuario, después sus sesiones.
    async lockActiveUser(userId: string) {
      const [user] = await db
        .select({ passwordHash: users.passwordHash })
        .from(users)
        .where(activeUser(userId))
        .for('update');
      return user;
    },

    async hasActiveFamily(userId: string, familyId: string, now: Date) {
      const [row] = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(
          and(
            eq(sessions.userId, userId),
            eq(sessions.familyId, familyId),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        )
        .limit(1);
      return row !== undefined;
    },

    async changePassword(userId: string, passwordHash: string, now: Date) {
      await db.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, userId));
    },

    async invalidatePasswordRecoveries(userId: string, now: Date) {
      await db
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(verificationTokens.userId, userId),
            eq(verificationTokens.type, 'password_reset'),
            isNull(verificationTokens.usedAt),
          ),
        );
    },

    async revokeOtherFamilies(userId: string, keptFamilyId: string, now: Date) {
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(sessions.userId, userId),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
            ne(sessions.familyId, keptFamilyId),
          ),
        );
    },
  };
}

export type PasswordTransaction = ReturnType<typeof createPasswordTransaction>;

export function createPasswordRepository(db: Db) {
  return {
    async findCredentials(userId: string) {
      const [user] = await db
        .select({ email: users.email, name: users.name, passwordHash: users.passwordHash })
        .from(users)
        .where(activeUser(userId));
      return user;
    },

    transaction<T>(operation: (tx: PasswordTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createPasswordTransaction(tx)));
    },
  };
}

export type PasswordRepository = ReturnType<typeof createPasswordRepository>;
