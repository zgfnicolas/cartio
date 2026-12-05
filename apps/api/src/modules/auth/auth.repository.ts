import { and, eq, gt, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users, verificationTokens } from '../../db/schema/index.ts';

type NewCustomer = { name: string; email: string; passwordHash: string; registeredAt: Date };
type EmailVerification = { userId: string; tokenHash: string; createdAt: Date; expiresAt: Date };
type VerifiedCustomer = { userId: string; passwordHash: string; verifiedAt: Date };

const activeCustomer = and(eq(users.role, 'customer'), isNull(users.deactivatedAt));
const unverifiedCustomer = and(activeCustomer, isNull(users.emailVerifiedAt));

function availableEmailToken(tokenHash: string, now: Date) {
  return and(
    eq(verificationTokens.tokenHash, tokenHash),
    eq(verificationTokens.type, 'email_verification'),
    isNull(verificationTokens.usedAt),
    gt(verificationTokens.expiresAt, now),
  );
}

function createAuthTransaction(db: Pick<Db, 'insert' | 'select' | 'update' | 'execute'>) {
  return {
    async insertCustomer({ name, email, passwordHash, registeredAt }: NewCustomer) {
      const [customer] = await db
        .insert(users)
        .values({
          name,
          email,
          passwordHash,
          role: 'customer',
          termsAcceptedAt: registeredAt,
          createdAt: registeredAt,
          updatedAt: registeredAt,
        })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });
      return customer;
    },

    async findRegisteredName(email: string) {
      const [user] = await db
        .select({ name: users.name })
        .from(users)
        .where(eq(users.email, email));
      return user?.name;
    },

    async insertEmailVerification({ userId, tokenHash, createdAt, expiresAt }: EmailVerification) {
      // Mismo recorrido a PostgreSQL para el reenvío de clientes verificados y sin verificar.
      const result = await db.execute(sql`
        INSERT INTO ${verificationTokens} (user_id, type, token_hash, created_at, expires_at)
        SELECT ${users.id}, 'email_verification'::verification_token_type, ${tokenHash},
               ${createdAt.toISOString()}::timestamptz, ${expiresAt.toISOString()}::timestamptz
        FROM ${users}
        WHERE ${eq(users.id, userId)} AND ${unverifiedCustomer}
      `);
      return result.rowCount === 1;
    },

    async lockUnverifiedCustomer(userId: string) {
      const [customer] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, userId), unverifiedCustomer))
        .for('update');
      return customer !== undefined;
    },

    async lockCustomerForResend(userId: string) {
      const [customer] = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
        })
        .from(users)
        .where(and(eq(users.id, userId), activeCustomer))
        .for('update');
      return customer;
    },

    async consumeEmailVerification(userId: string, tokenHash: string, now: Date) {
      const [token] = await db
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(and(eq(verificationTokens.userId, userId), availableEmailToken(tokenHash, now)))
        .returning({ id: verificationTokens.id });
      return token !== undefined;
    },

    async verifyCustomer({ userId, passwordHash, verifiedAt }: VerifiedCustomer) {
      await db
        .update(users)
        .set({ passwordHash, emailVerifiedAt: verifiedAt, updatedAt: verifiedAt })
        .where(eq(users.id, userId));
    },

    async revokeSessions(userId: string, revokedAt: Date) {
      await db
        .update(sessions)
        .set({ revokedAt })
        .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)));
    },
  };
}

export function createAuthRepository(db: Db) {
  return {
    transaction<T>(operation: (tx: ReturnType<typeof createAuthTransaction>) => Promise<T>) {
      return db.transaction((tx) => operation(createAuthTransaction(tx)));
    },

    async findActivePrincipal(userId: string) {
      const [user] = await db
        .select({ id: users.id, role: users.role, emailVerifiedAt: users.emailVerifiedAt })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deactivatedAt)));
      return user
        ? { id: user.id, role: user.role, emailVerified: user.emailVerifiedAt !== null }
        : null;
    },

    async findEmailVerificationUser(tokenHash: string, now: Date) {
      const [match] = await db
        .select({ userId: verificationTokens.userId })
        .from(verificationTokens)
        .innerJoin(users, eq(users.id, verificationTokens.userId))
        .where(and(availableEmailToken(tokenHash, now), unverifiedCustomer));
      return match?.userId;
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
