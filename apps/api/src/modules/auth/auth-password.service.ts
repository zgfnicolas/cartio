import type { ChangePasswordRequest } from '@cartio/shared';
import {
  hashPassword as defaultHashPassword,
  verifyPassword as defaultVerifyPassword,
} from '../../lib/password-hasher.ts';
import type { PasswordRepository } from './auth-password.repository.ts';
import { isDemoAccountEmail } from './auth-sessions.service.ts';
import type { PasswordChangedRecipient } from './auth.service.ts';

type PasswordChangeErrorCode =
  'unauthenticated' | 'invalid_password' | 'password_unchanged' | 'demo_account_locked';

export class PasswordChangeError extends Error {
  readonly code: PasswordChangeErrorCode;

  constructor(code: PasswordChangeErrorCode) {
    super(code);
    this.code = code;
  }
}

type PasswordServiceDeps = {
  repository: PasswordRepository;
  now?: () => Date;
  demoMode?: boolean;
  hashPassword?: typeof defaultHashPassword;
  verifyPassword?: typeof defaultVerifyPassword;
};

export type ChangePasswordInput = ChangePasswordRequest & {
  userId: string;
  /** Familia (`sid`) de la sesión desde la que se cambia: es la que no se cierra. */
  familyId: string | undefined;
};

export function createPasswordService({
  repository,
  now = () => new Date(),
  demoMode = false,
  hashPassword = defaultHashPassword,
  verifyPassword = defaultVerifyPassword,
}: PasswordServiceDeps) {
  return {
    /**
     * RN-46: cambia la contraseña con la actual como prueba. Devuelve a quién avisar (#433); el
     * aviso lo manda el controlador después de responder.
     */
    async changePassword({
      userId,
      familyId,
      currentPassword,
      newPassword,
      signOutOtherSessions,
    }: ChangePasswordInput): Promise<PasswordChangedRecipient> {
      // Sin saber cuál es la sesión actual, "las otras" serían todas.
      if (!familyId && signOutOtherSessions) throw new PasswordChangeError('unauthenticated');
      const user = await repository.findCredentials(userId);
      if (!user) throw new PasswordChangeError('unauthenticated');
      // Las cuentas de demo las comparten varias personas (#290).
      if (demoMode && isDemoAccountEmail(user.email)) {
        throw new PasswordChangeError('demo_account_locked');
      }
      if (!(await verifyPassword(user.passwordHash, currentPassword))) {
        throw new PasswordChangeError('invalid_password');
      }
      if (await verifyPassword(user.passwordHash, newPassword)) {
        throw new PasswordChangeError('password_unchanged');
      }
      // Argon2id es caro: se hashea antes de abrir la transacción.
      const passwordHash = await hashPassword(newPassword);

      return repository.transaction(async (tx) => {
        const locked = await tx.lockActiveUser(userId);
        if (!locked) throw new PasswordChangeError('unauthenticated');
        // Otro cambio pudo ganar la carrera: la actual que se probó ya no es la de la cuenta.
        if (locked.passwordHash !== user.passwordHash) {
          throw new PasswordChangeError('invalid_password');
        }
        const changedAt = now();
        // `requireAuth` miró la sesión antes del bloqueo y otra pudo cerrarla mientras tanto.
        if (familyId && !(await tx.hasActiveFamily(userId, familyId, changedAt))) {
          throw new PasswordChangeError('unauthenticated');
        }
        await tx.changePassword(userId, passwordHash, changedAt);
        await tx.invalidatePasswordRecoveries(userId, changedAt);
        if (signOutOtherSessions && familyId) {
          await tx.revokeOtherFamilies(userId, familyId, changedAt);
        }
        return {
          email: user.email,
          name: user.name,
          changedAt,
          sessionsClosed: signOutOtherSessions ? 'others' : 'none',
        };
      });
    },
  };
}

export type PasswordService = ReturnType<typeof createPasswordService>;
