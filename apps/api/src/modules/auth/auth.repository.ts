import { and, eq, exists, gt, gte, isNull, notExists, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users, verificationTokens } from '../../db/schema/index.ts';
import type { AccessTokenClaims } from '../../lib/access-token.ts';

type NewCustomer = {
  name: string;
  email: string;
  passwordHash: string;
  registeredAt: Date;
  termsAcceptedAt?: Date | null;
};
type EmailVerification = { userId: string; tokenHash: string; createdAt: Date; expiresAt: Date };
type VerifiedCustomer = { userId: string; passwordHash: string; verifiedAt: Date };

const activeCustomer = and(eq(users.role, 'customer'), isNull(users.deactivatedAt));
const unverifiedCustomer = and(activeCustomer, isNull(users.emailVerifiedAt));

function availableToken(
  tokenHash: string,
  now: Date,
  type: typeof verificationTokens.$inferSelect.type = 'email_verification',
) {
  return and(
    eq(verificationTokens.tokenHash, tokenHash),
    eq(verificationTokens.type, type),
    isNull(verificationTokens.usedAt),
    gt(verificationTokens.expiresAt, now),
  );
}

function createAuthTransaction(db: Pick<Db, 'insert' | 'select' | 'update' | 'execute'>) {
  return {
    async insertCustomer(
      this: void,
      { name, email, passwordHash, registeredAt, termsAcceptedAt = registeredAt }: NewCustomer,
    ) {
      const [customer] = await db
        .insert(users)
        .values({
          name,
          email,
          passwordHash,
          role: 'customer',
          termsAcceptedAt,
          createdAt: registeredAt,
          updatedAt: registeredAt,
        })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });
      return customer;
    },

    async findRegisteredAccount(email: string) {
      const [user] = await db
        .select({
          id: users.id,
          name: users.name,
          unverified: sql<boolean>`${unverifiedCustomer}`,
        })
        .from(users)
        .where(eq(users.email, email));
      return user;
    },

    async insertEmailVerification(
      this: void,
      { userId, tokenHash, createdAt, expiresAt }: EmailVerification,
    ) {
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
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(and(eq(users.id, userId), unverifiedCustomer))
        .for('update');
      return customer;
    },

    async lockUnverifiedCustomerByEmail(email: string) {
      const [customer] = await db
        .select({ id: users.id, email: users.email, name: users.name })
        .from(users)
        .where(and(eq(users.email, email), unverifiedCustomer))
        .for('update');
      return customer;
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

    async insertPasswordRecovery({
      email,
      tokenHash,
      createdAt,
      expiresAt,
    }: Omit<EmailVerification, 'userId'> & { email: string }) {
      const result = await db.execute<{ name: string }>(sql`
        WITH account AS (
          SELECT ${users.id}, ${users.name} FROM ${users}
          WHERE ${eq(users.email, email)} AND ${activeCustomer}
          FOR UPDATE
        ), inserted AS (
          INSERT INTO ${verificationTokens} (user_id, type, token_hash, created_at, expires_at)
          SELECT id, 'password_reset'::verification_token_type, ${tokenHash},
                 ${createdAt.toISOString()}::timestamptz, ${expiresAt.toISOString()}::timestamptz
          FROM account RETURNING user_id
        )
        SELECT account.name FROM account JOIN inserted ON inserted.user_id = account.id
      `);
      return result.rows[0];
    },

    async lockActiveCustomer(userId: string) {
      const [user] = await db
        .select({ email: users.email, name: users.name })
        .from(users)
        .where(and(eq(users.id, userId), activeCustomer))
        .for('update');
      return user;
    },

    async consumePasswordRecovery(userId: string, tokenHash: string, now: Date) {
      const [token] = await db
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(verificationTokens.userId, userId),
            availableToken(tokenHash, now, 'password_reset'),
          ),
        )
        .returning({ id: verificationTokens.id });
      return token !== undefined;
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

    async changePassword(userId: string, passwordHash: string, now: Date) {
      await db.update(users).set({ passwordHash, updatedAt: now }).where(eq(users.id, userId));
    },

    async consumeEmailVerification(userId: string, tokenHash: string, now: Date) {
      const [token] = await db
        .update(verificationTokens)
        .set({ usedAt: now })
        .where(and(eq(verificationTokens.userId, userId), availableToken(tokenHash, now)))
        .returning({ id: verificationTokens.id });
      return token !== undefined;
    },

    // RN-22: abrir el enlace de recuperación también prueba que el email es de la persona.
    async verifyIfUnverified(userId: string, verifiedAt: Date) {
      await db
        .update(users)
        .set({ emailVerifiedAt: verifiedAt })
        .where(and(eq(users.id, userId), isNull(users.emailVerifiedAt)));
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

export function createOwnerAccountTransaction(
  db: Pick<Db, 'insert' | 'select' | 'update' | 'execute'>,
) {
  const { insertCustomer, insertEmailVerification } = createAuthTransaction(db);
  return {
    insertCustomer,
    insertEmailVerification,
    async lockAccount(email: string) {
      // La baja del #41 usa el mismo bloqueo antes de verificar la propiedad.
      const [account] = await db
        .select({
          id: users.id,
          email: users.email,
          name: users.name,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
          deactivatedAt: users.deactivatedAt,
        })
        .from(users)
        .where(eq(users.email, email))
        .for('update');
      return account;
    },
  };
}

export function createAuthRepository(db: Db, now: () => Date = () => new Date()) {
  return {
    transaction<T>(operation: (tx: ReturnType<typeof createAuthTransaction>) => Promise<T>) {
      return db.transaction((tx) => operation(createAuthTransaction(tx)));
    },

    async findActivePrincipal(userId: string, claims?: AccessTokenClaims) {
      // Los JWT anteriores al cambio no tienen familia. Pueden vencer normalmente salvo que se haya cambiado la contraseña.
      const activeSession = claims?.familyId
        ? exists(
            db
              .select({ id: sessions.id })
              .from(sessions)
              .where(
                and(
                  eq(sessions.userId, userId),
                  eq(sessions.familyId, claims.familyId),
                  isNull(sessions.revokedAt),
                  gt(sessions.expiresAt, now()),
                ),
              ),
          )
        : claims &&
          notExists(
            db
              .select({ id: verificationTokens.id })
              .from(verificationTokens)
              .where(
                and(
                  eq(verificationTokens.userId, userId),
                  eq(verificationTokens.type, 'password_reset'),
                  gte(verificationTokens.usedAt, new Date(claims.issuedAt * 1000)),
                ),
              ),
          );
      const [user] = await db
        .select({ id: users.id, role: users.role, emailVerifiedAt: users.emailVerifiedAt })
        .from(users)
        .where(and(eq(users.id, userId), isNull(users.deactivatedAt), activeSession));
      return user
        ? { id: user.id, role: user.role, emailVerified: user.emailVerifiedAt !== null }
        : null;
    },

    async findEmailVerificationUser(tokenHash: string, now: Date) {
      const [match] = await db
        .select({ userId: verificationTokens.userId })
        .from(verificationTokens)
        .innerJoin(users, eq(users.id, verificationTokens.userId))
        .where(and(availableToken(tokenHash, now), unverifiedCustomer));
      return match?.userId;
    },

    async findPasswordRecoveryUser(tokenHash: string, now: Date) {
      const [match] = await db
        .select({ userId: verificationTokens.userId })
        .from(verificationTokens)
        .innerJoin(users, eq(users.id, verificationTokens.userId))
        .where(and(availableToken(tokenHash, now, 'password_reset'), activeCustomer));
      return match?.userId;
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
