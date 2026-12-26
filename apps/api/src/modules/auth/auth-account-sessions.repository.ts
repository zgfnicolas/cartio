import { and, desc, eq, gt, isNull, max, min, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users } from '../../db/schema/index.ts';

function createAccountSessionsTransaction(db: Pick<Db, 'select' | 'update'>) {
  // Sesiones que todavía sirven: sin revocar y sin vencer.
  const active = (userId: string, now: Date) =>
    and(eq(sessions.userId, userId), isNull(sessions.revokedAt), gt(sessions.expiresAt, now));

  return {
    // Mismo orden de bloqueo que el refresh: primero el usuario, después sus sesiones.
    async lockActiveUser(userId: string) {
      const [user] = await db
        .select({ email: users.email })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deactivatedAt)))
        .for('update');
      return user;
    },

    async hasActiveFamily(userId: string, familyId: string, now: Date) {
      const [row] = await db
        .select({ id: sessions.id })
        .from(sessions)
        .where(and(active(userId, now), eq(sessions.familyId, familyId)))
        .limit(1);
      return row !== undefined;
    },

    /** `false` si la familia no es del usuario o ya no está activa. */
    async revokeActiveFamily(userId: string, familyId: string, now: Date) {
      const rows = await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(active(userId, now), eq(sessions.familyId, familyId)))
        .returning({ id: sessions.id });
      return rows.length > 0;
    },

    async revokeOtherFamilies(userId: string, keptFamilyId: string, now: Date) {
      await db
        .update(sessions)
        .set({ revokedAt: now })
        .where(and(active(userId, now), ne(sessions.familyId, keptFamilyId)));
    },
  };
}

export type AccountSessionsTransaction = ReturnType<typeof createAccountSessionsTransaction>;

export function createAccountSessionsRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: AccountSessionsTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createAccountSessionsTransaction(tx)));
    },

    async findUserEmail(userId: string) {
      const [user] = await db
        .select({ email: users.email })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deactivatedAt)));
      return user?.email;
    },

    /** Una fila por familia, de la usada más recientemente a la más vieja. */
    async listFamilies(userId: string) {
      return db
        .select({
          familyId: sessions.familyId,
          startedAt: min(sessions.createdAt),
          lastActiveAt: max(sessions.createdAt),
          expiresAt: max(sessions.expiresAt),
          revoked: sql<boolean>`bool_or(${sessions.revokedAt} is not null)`,
          // El último `User-Agent` informado: un refresh sin ese header no lo borra.
          userAgent: sql<
            string | null
          >`(array_agg(${sessions.userAgent} order by ${sessions.createdAt} desc) filter (where ${sessions.userAgent} is not null))[1]`,
        })
        .from(sessions)
        .where(eq(sessions.userId, userId))
        .groupBy(sessions.familyId)
        .orderBy(desc(max(sessions.createdAt)));
    },
  };
}

export type AccountSessionsRepository = ReturnType<typeof createAccountSessionsRepository>;
