import type { RegisterRequest, VerifyEmailRequest } from '@cartio/shared';
import type { MailTemplateInput } from '../../lib/mail/templates.ts';
import { hashPassword as defaultHashPassword } from '../../lib/password-hasher.ts';
import type { AuthRepository } from './auth.repository.ts';
import { createOpaqueAuthToken, hashOpaqueAuthToken } from './auth-token.ts';

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;

function createEmailVerification(createdAt: Date) {
  const token = createOpaqueAuthToken();
  return {
    token,
    record: {
      tokenHash: hashOpaqueAuthToken(token),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + EMAIL_VERIFICATION_TTL_MS),
    },
  };
}

export class InvalidEmailVerificationError extends Error {}
export class InvalidVerificationRequesterError extends Error {}

type AuthServiceDeps = {
  repository: AuthRepository;
  now?: () => Date;
  hashPassword?: typeof defaultHashPassword;
};

export function createAuthService({
  repository,
  now = () => new Date(),
  hashPassword = defaultHashPassword,
}: AuthServiceDeps) {
  return {
    async register({ name, email, password }: RegisterRequest): Promise<MailTemplateInput> {
      // HU-01: el trabajo de Argon2id se hace antes de saber si el email ya existe.
      const passwordHash = await hashPassword(password);
      const registeredAt = now();
      const { token, record } = createEmailVerification(registeredAt);

      return repository.transaction(async (tx) => {
        const customer = await tx.insertCustomer({ name, email, passwordHash, registeredAt });
        if (!customer) {
          const registeredName = await tx.findRegisteredName(email);
          if (registeredName === undefined) throw new Error('La cuenta cambió durante el registro');
          return { kind: 'registration_attempt', to: email, name: registeredName };
        }

        // RN-22: la base guarda solo el hash y el enlace vence a las 24 h.
        if (!(await tx.insertEmailVerification({ userId: customer.id, ...record }))) {
          throw new Error('No se pudo crear el enlace de verificación del registro');
        }
        return { kind: 'email_verification', to: email, name, token };
      });
    },

    async resendVerification(
      userId: string,
      consumeQuota: (email: string) => void,
    ): Promise<MailTemplateInput | null> {
      return repository.transaction(async (tx) => {
        // RN-22: el reenvío comparte el bloqueo del usuario con la verificación.
        const customer = await tx.lockCustomerForResend(userId);
        if (!customer) throw new InvalidVerificationRequesterError();
        consumeQuota(customer.email);
        const { token, record } = createEmailVerification(now());
        if (!(await tx.insertEmailVerification({ userId: customer.id, ...record }))) return null;
        return { kind: 'email_verification', to: customer.email, name: customer.name, token };
      });
    },

    async verifyEmail({ token, newPassword }: VerifyEmailRequest): Promise<void> {
      const tokenHash = hashOpaqueAuthToken(token);
      const userId = await repository.findEmailVerificationUser(tokenHash, now());
      if (!userId) throw new InvalidEmailVerificationError();
      const passwordHash = await hashPassword(newPassword);

      await repository.transaction(async (tx) => {
        // RN-22: una sola transición por cuenta, incluso si dos enlaces vigentes compiten.
        if (!(await tx.lockUnverifiedCustomer(userId))) throw new InvalidEmailVerificationError();
        const verifiedAt = now();
        if (!(await tx.consumeEmailVerification(userId, tokenHash, verifiedAt))) {
          throw new InvalidEmailVerificationError();
        }
        await tx.verifyCustomer({ userId, passwordHash, verifiedAt });
        await tx.revokeSessions(userId, verifiedAt);
      });
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
