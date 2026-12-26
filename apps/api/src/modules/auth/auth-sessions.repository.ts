import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users } from '../../db/schema/index.ts';

const loginUserColumns = {
  id: users.id,
  role: users.role,
  passwordHash: users.passwordHash,
  emailVerifiedAt: users.emailVerifiedAt,
};

type NewSession = Pick<
  typeof sessions.$inferInsert,
  'userId' | 'familyId' | 'refreshTokenHash' | 'createdAt' | 'expiresAt' | 'userAgent'
>;

function createSessionTransaction(db: Pick<Db, 'insert' | 'select' | 'update'>) {
  return {
    async lockActiveUser(userId: string) {
      const [user] = await db
        .select(loginUserColumns)
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deactivatedAt)))
        .for('update');
      return user;
    },

    async findSession(userId: string, refreshTokenHash: string) {
      const [session] = await db
        .select({
          id: sessions.id,
          familyId: sessions.familyId,
          expiresAt: sessions.expiresAt,
          usedAt: sessions.usedAt,
          revokedAt: sessions.revokedAt,
        })
        .from(sessions)
        .where(and(eq(sessions.userId, userId), eq(sessions.refreshTokenHash, refreshTokenHash)));
      return session;
    },

    async insertSession(session: NewSession) {
      await db.insert(sessions).values(session);
    },

    async consumeSession(sessionId: string, now: Date) {
      const [session] = await db
        .update(sessions)
        .set({ usedAt: now })
        .where(
          and(
            eq(sessions.id, sessionId),
            isNull(sessions.usedAt),
            isNull(sessions.revokedAt),
            gt(sessions.expiresAt, now),
          ),
        )
        .returning({ id: sessions.id });
      return session !== undefined;
    },

    async revokeFamily(userId: string, familyId: string, now: Date) {
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(
          and(
            eq(sessions.userId, userId),
            eq(sessions.familyId, familyId),
            isNull(sessions.revokedAt),
          ),
        );
    },
  };
}

export type AuthSessionTransaction = ReturnType<typeof createSessionTransaction>;

export function createAuthSessionsRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: AuthSessionTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createSessionTransaction(tx)));
    },

    async findActiveUserByEmail(email: string) {
      const [user] = await db
        .select(loginUserColumns)
        .from(users)
        .where(and(eq(users.email, email), isNull(users.deactivatedAt)));
      return user;
    },

    async findUserIdByRefreshHash(refreshTokenHash: string) {
      const [session] = await db
        .select({ userId: sessions.userId })
        .from(sessions)
        .where(eq(sessions.refreshTokenHash, refreshTokenHash));
      return session?.userId;
    },
  };
}

export type AuthSessionsRepository = ReturnType<typeof createAuthSessionsRepository>;
