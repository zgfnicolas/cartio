import type { UserSession, UserSessionListResponse, UserSessionStatus } from '@cartio/shared';
import type {
  AccountSessionsRepository,
  AccountSessionsTransaction,
} from './auth-account-sessions.repository.ts';
import { isDemoAccountEmail } from './auth-sessions.service.ts';
import { describeUserAgent } from './auth-user-agent.ts';

// Cuántas sesiones cerradas o vencidas se muestran, además de las activas.
const PAST_SESSIONS_LIMIT = 10;

type AccountSessionErrorCode = 'unauthenticated' | 'session_not_found' | 'shared_account';

export class AccountSessionError extends Error {
  readonly code: AccountSessionErrorCode;

  constructor(code: AccountSessionErrorCode) {
    super(code);
    this.code = code;
  }
}

export type CurrentSession = { userId: string; familyId: string | undefined };

type AccountSessionsDeps = {
  repository: AccountSessionsRepository;
  now?: () => Date;
  demoMode?: boolean;
};

export function createAccountSessionsService({
  repository,
  now = () => new Date(),
  demoMode = false,
}: AccountSessionsDeps) {
  // Las cuentas de demo las usan varias personas a la vez: nadie ve ni cierra las de otra.
  const isShared = (email: string) => demoMode && isDemoAccountEmail(email);

  /**
   * Bloquea al usuario y vuelve a validar la sesión que pide: `requireAuth` la miró antes del
   * bloqueo, y mientras tanto otra pudo cerrarla.
   */
  async function lockRequester(
    tx: AccountSessionsTransaction,
    { userId, familyId }: CurrentSession,
  ) {
    const user = await tx.lockActiveUser(userId);
    if (!user || (familyId && !(await tx.hasActiveFamily(userId, familyId, now())))) {
      throw new AccountSessionError('unauthenticated');
    }
    return user;
  }

  return {
    async list({ userId, familyId }: CurrentSession): Promise<UserSessionListResponse> {
      const email = await repository.findUserEmail(userId);
      if (!email) throw new AccountSessionError('unauthenticated');
      const sharedAccount = isShared(email);
      const listedAt = now();

      const sessions: UserSession[] = [];
      for (const family of await repository.listFamilies(userId)) {
        const { startedAt, lastActiveAt, expiresAt } = family;
        if (!startedAt || !lastActiveAt || !expiresAt) continue;
        const current = family.familyId === familyId;
        if (sharedAccount && !current) continue;
        let status: UserSessionStatus = 'active';
        if (family.revoked) status = 'closed';
        else if (expiresAt <= listedAt) status = 'expired';
        sessions.push({
          id: family.familyId,
          ...describeUserAgent(family.userAgent),
          startedAt: startedAt.toISOString(),
          lastActiveAt: lastActiveAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
          status,
          current,
        });
      }

      // La actual va primera; las demás activas y después el historial acotado.
      const activeSessions = sessions
        .filter(({ status }) => status === 'active')
        .toSorted((a, b) => Number(b.current) - Number(a.current));
      const past = sessions
        .filter(({ status }) => status !== 'active')
        .slice(0, PAST_SESSIONS_LIMIT);
      return { items: [...activeSessions, ...past], sharedAccount };
    },

    async revoke(requester: CurrentSession, targetFamilyId: string): Promise<void> {
      const { userId, familyId } = requester;
      await repository.transaction(async (tx) => {
        const user = await lockRequester(tx, requester);
        // En una cuenta compartida las sesiones ajenas no existen para quien pregunta.
        if (isShared(user.email) && targetFamilyId !== familyId) {
          throw new AccountSessionError('session_not_found');
        }
        if (!(await tx.revokeActiveFamily(userId, targetFamilyId, now()))) {
          throw new AccountSessionError('session_not_found');
        }
      });
    },

    async revokeOthers({ userId, familyId }: CurrentSession): Promise<void> {
      // Sin saber cuál es la actual, "las demás" las cerraría todas.
      if (!familyId) throw new AccountSessionError('unauthenticated');
      await repository.transaction(async (tx) => {
        const user = await lockRequester(tx, { userId, familyId });
        if (isShared(user.email)) throw new AccountSessionError('shared_account');
        await tx.revokeOtherFamilies(userId, familyId, now());
      });
    },
  };
}

export type AccountSessionsService = ReturnType<typeof createAccountSessionsService>;
