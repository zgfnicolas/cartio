import { randomUUID } from 'node:crypto';
import type { DemoLoginRequest, DemoRole, LoginRequest } from '@cartio/shared';
import type { AccessTokenPrincipal } from '../../lib/access-token.ts';
import { verifyPassword as defaultVerifyPassword } from '../../lib/password-hasher.ts';
import type { AuthSessionsRepository, AuthSessionTransaction } from './auth-sessions.repository.ts';
import { createOpaqueAuthToken, hashOpaqueAuthToken } from './auth-token.ts';

// Hash de una frase ficticia, con los mismos parámetros que las contraseñas de Cartio.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$C++jxPhTsRDbmVcNuNPoaQ$RzFVxmJE+RmBRpWgnCW+jjyTchHA67XLAVIdUedoodI';
const DAY_MS = 86_400_000;

// Cuentas fijas del seed (docs/demo-data.md). Nunca se acepta un email desde el cliente (#290).
const DEMO_ACCOUNT_EMAILS: Readonly<Record<DemoRole, string>> = {
  customer: 'ana@cartio-demo.invalid',
  staff: 'bruno@cartio-demo.invalid',
  owner: 'carla@cartio-demo.invalid',
  admin: 'admin@cartio-demo.invalid',
};

type AuthSessionErrorCode =
  | 'invalid_credentials'
  | 'unauthenticated'
  | 'sessions_not_configured'
  | 'demo_disabled'
  | 'demo_account_unavailable';

export class AuthSessionError extends Error {
  readonly code: AuthSessionErrorCode;

  constructor(code: AuthSessionErrorCode) {
    super(code);
    this.code = code;
  }
}

type SignAccessToken = (principal: AccessTokenPrincipal & { familyId: string }) => Promise<string>;
type ActiveUser = NonNullable<Awaited<ReturnType<AuthSessionTransaction['lockActiveUser']>>>;

export type SessionCredentials = { accessToken: string; refreshToken: string; expiresAt: Date };

type AuthSessionsDeps = {
  repository: AuthSessionsRepository;
  signAccessToken: SignAccessToken | undefined;
  refreshTokenTtlDays: number;
  logger: { warn(fields: { event: 'refresh_reused'; userId: string }, message: string): void };
  now?: () => Date;
  verifyPassword?: typeof defaultVerifyPassword;
  demoMode?: boolean;
};

async function issueSession(
  tx: AuthSessionTransaction,
  user: ActiveUser,
  familyId: string,
  createdAt: Date,
  expiresAt: Date,
  signAccessToken: SignAccessToken,
): Promise<SessionCredentials> {
  const refreshToken = createOpaqueAuthToken();
  await tx.insertSession({
    userId: user.id,
    familyId,
    refreshTokenHash: hashOpaqueAuthToken(refreshToken),
    createdAt,
    expiresAt,
  });
  const accessToken = await signAccessToken({
    userId: user.id,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
    familyId,
  });
  return { accessToken, refreshToken, expiresAt };
}

export function createAuthSessionsService({
  repository,
  signAccessToken,
  refreshTokenTtlDays,
  logger,
  now = () => new Date(),
  verifyPassword = defaultVerifyPassword,
  demoMode = false,
}: AuthSessionsDeps) {
  const refreshTokenTtlMs = refreshTokenTtlDays * DAY_MS;

  return {
    async login({ email, password }: LoginRequest): Promise<SessionCredentials> {
      if (!signAccessToken) throw new AuthSessionError('sessions_not_configured');
      const candidate = await repository.findActiveUserByEmail(email);
      const valid = await verifyPassword(candidate?.passwordHash ?? DUMMY_PASSWORD_HASH, password);
      if (!candidate || !valid) throw new AuthSessionError('invalid_credentials');

      return repository.transaction(async (tx) => {
        // RN-22 y RN-23: la cuenta puede cambiar mientras se verifica la contraseña.
        const user = await tx.lockActiveUser(candidate.id);
        if (!user || user.passwordHash !== candidate.passwordHash) {
          throw new AuthSessionError('invalid_credentials');
        }
        const createdAt = now();
        const expiresAt = new Date(createdAt.getTime() + refreshTokenTtlMs);
        return issueSession(tx, user, randomUUID(), createdAt, expiresAt, signAccessToken);
      });
    },

    async demoLogin({ role }: DemoLoginRequest): Promise<SessionCredentials> {
      if (!demoMode) throw new AuthSessionError('demo_disabled');
      if (!signAccessToken) throw new AuthSessionError('sessions_not_configured');
      const candidate = await repository.findActiveUserByEmail(DEMO_ACCOUNT_EMAILS[role]);
      if (!candidate) throw new AuthSessionError('demo_account_unavailable');

      return repository.transaction(async (tx) => {
        // RN-23: solo usuarios activos (sin baja), bloqueados antes de emitir la sesión.
        const user = await tx.lockActiveUser(candidate.id);
        // RN-27: el rol global del administrador queda aislado de las cuentas de cliente/comercio.
        const expectedGlobalRole = role === 'admin' ? 'admin' : 'customer';
        if (!user || user.role !== expectedGlobalRole) {
          throw new AuthSessionError('demo_account_unavailable');
        }
        const createdAt = now();
        const expiresAt = new Date(createdAt.getTime() + refreshTokenTtlMs);
        // RN-22: issueSession conserva emailVerified según emailVerifiedAt sin marcarlo como verificado.
        return issueSession(tx, user, randomUUID(), createdAt, expiresAt, signAccessToken);
      });
    },

    async refresh(presentedToken: string | undefined): Promise<SessionCredentials> {
      if (!signAccessToken) throw new AuthSessionError('sessions_not_configured');
      if (!presentedToken) throw new AuthSessionError('unauthenticated');
      const refreshTokenHash = hashOpaqueAuthToken(presentedToken);
      const userId = await repository.findUserIdByRefreshHash(refreshTokenHash);
      if (!userId) throw new AuthSessionError('unauthenticated');

      const result = await repository.transaction(async (tx) => {
        // Mismo orden que la verificación de email: primero el usuario, después las sesiones.
        const user = await tx.lockActiveUser(userId);
        if (!user) throw new AuthSessionError('unauthenticated');
        const session = await tx.findSession(userId, refreshTokenHash);
        const refreshedAt = now();
        if (!session || session.revokedAt || session.expiresAt <= refreshedAt) {
          throw new AuthSessionError('unauthenticated');
        }

        if (session.usedAt) {
          await tx.revokeFamily(userId, session.familyId, refreshedAt);
          return null; // La revocación se confirma antes de responder 401.
        }
        if (!(await tx.consumeSession(session.id, refreshedAt))) {
          throw new AuthSessionError('unauthenticated');
        }
        return issueSession(
          tx,
          user,
          session.familyId,
          refreshedAt,
          session.expiresAt,
          signAccessToken,
        );
      });

      if (!result) {
        logger.warn({ event: 'refresh_reused', userId }, 'Se reutilizó un refresh de sesión');
        throw new AuthSessionError('unauthenticated');
      }
      return result;
    },

    async logout(presentedToken: string | undefined): Promise<void> {
      if (!presentedToken) return;
      const refreshTokenHash = hashOpaqueAuthToken(presentedToken);
      const userId = await repository.findUserIdByRefreshHash(refreshTokenHash);
      if (!userId) return;

      await repository.transaction(async (tx) => {
        if (!(await tx.lockActiveUser(userId))) return;
        const session = await tx.findSession(userId, refreshTokenHash);
        const revokedAt = now();
        if (session && !session.revokedAt && session.expiresAt > revokedAt) {
          await tx.revokeFamily(userId, session.familyId, revokedAt);
        }
      });
    },
  };
}

export type AuthSessionsService = ReturnType<typeof createAuthSessionsService>;
