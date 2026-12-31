import type {
  RegisterRequest,
  ResetPasswordRequest,
  VerifyEmailRequest,
  VerifyEmailResponse,
} from '@cartio/shared';
import type { MailTemplateInput } from '../../lib/mail/templates.ts';
import { hashPassword as defaultHashPassword } from '../../lib/password-hasher.ts';
import type { AuthRepository, createOwnerAccountTransaction } from './auth.repository.ts';
import { createOpaqueAuthToken, hashOpaqueAuthToken } from './auth-token.ts';

const EMAIL_VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RECOVERY_TTL_MS = 60 * 60 * 1000;

function createEmailVerification(createdAt: Date, ttlMs = EMAIL_VERIFICATION_TTL_MS) {
  const token = createOpaqueAuthToken();
  return {
    token,
    record: {
      tokenHash: hashOpaqueAuthToken(token),
      createdAt,
      expiresAt: new Date(createdAt.getTime() + ttlMs),
    },
  };
}

export class InvalidEmailVerificationError extends Error {}
export class InvalidPasswordRecoveryError extends Error {}

type OwnerAccountErrorCode = 'admin_cannot_own_merchant' | 'owner_unavailable';

export class OwnerAccountError extends Error {
  readonly code: OwnerAccountErrorCode;

  constructor(code: OwnerAccountErrorCode) {
    super(code);
    this.code = code;
  }
}

type OwnerAccountTransaction = ReturnType<typeof createOwnerAccountTransaction>;
type OwnerWelcomeMail = Extract<MailTemplateInput, { kind: 'owner_welcome' }>;

async function prepareOwnerWelcomeMail(
  transaction: Pick<OwnerAccountTransaction, 'insertEmailVerification'>,
  account: { id: string; email: string; name: string },
  merchantName: string,
  now: Date,
): Promise<OwnerWelcomeMail | null> {
  const { token, record } = createEmailVerification(now);
  if (!(await transaction.insertEmailVerification({ userId: account.id, ...record }))) return null;
  return { kind: 'owner_welcome', to: account.email, name: account.name, merchantName, token };
}

export function createOwnerAccountService(
  transaction: OwnerAccountTransaction,
  now: () => Date = () => new Date(),
) {
  return {
    async prepareOwner(email: string, merchantName: string) {
      let account = await transaction.lockAccount(email);
      if (!account) {
        const passwordHash = await defaultHashPassword(createOpaqueAuthToken());
        await transaction.insertCustomer({
          name: 'Responsable del comercio',
          email,
          passwordHash,
          registeredAt: now(),
          termsAcceptedAt: null,
        });
        // Otra alta pudo crear la cuenta entre la búsqueda y el INSERT. Se decide con la fila bloqueada.
        account = await transaction.lockAccount(email);
      }
      if (!account || account.deactivatedAt) throw new OwnerAccountError('owner_unavailable');
      if (account.role !== 'customer') throw new OwnerAccountError('admin_cannot_own_merchant');
      if (account.emailVerifiedAt) return { id: account.id, welcome: null };

      const welcome = await prepareOwnerWelcomeMail(transaction, account, merchantName, now());
      if (!welcome) throw new Error('No se pudo preparar el enlace de bienvenida del dueño');
      return { id: account.id, welcome };
    },
  };
}

export type OwnerAccountService = ReturnType<typeof createOwnerAccountService>;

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
    /**
     * RN-22, HU-01: el registro no pide contraseña. La cuenta nace con el hash de un secreto que
     * nadie conoce y la persona elige la suya desde el enlace del mail, así nadie puede ocupar un
     * email ajeno. Devuelve el mail a mandar, o `null` si no corresponde ninguno.
     */
    async register(
      { name, email }: RegisterRequest,
      resendAllowed: boolean,
    ): Promise<MailTemplateInput | null> {
      // HU-01: el trabajo de Argon2id se hace antes de saber si el email ya existe.
      const passwordHash = await hashPassword(createOpaqueAuthToken());
      const registeredAt = now();
      const { token, record } = createEmailVerification(registeredAt);

      return repository.transaction(async (tx) => {
        const customer = await tx.insertCustomer({ name, email, passwordHash, registeredAt });
        if (customer) {
          // RN-22: la base guarda solo el hash y el enlace vence a las 24 h.
          if (!(await tx.insertEmailVerification({ userId: customer.id, ...record }))) {
            throw new Error('No se pudo crear el enlace de verificación del registro');
          }
          return { kind: 'email_verification', to: email, name, token };
        }

        const existing = await tx.findRegisteredAccount(email);
        if (!existing) throw new Error('La cuenta cambió durante el registro');
        if (!existing.unverified) {
          return { kind: 'registration_attempt', to: email, name: existing.name };
        }
        // Cuenta pendiente: registrarse de nuevo reenvía el enlace, dentro del cupo por email. La
        // ruta ya gastó el cupo para cualquier email (RNF-08), así el cupo no delata la cuenta. Si
        // la transacción falla, el cupo queda gastado: se pierde a lo sumo un reenvío.
        if (!resendAllowed) return null;
        if (!(await tx.insertEmailVerification({ userId: existing.id, ...record }))) return null;
        return { kind: 'email_verification', to: email, name: existing.name, token };
      });
    },

    /** RN-22: reenvío público por email. No revela si la cuenta existe ni si ya verificó. */
    async resendVerification(email: string): Promise<MailTemplateInput | null> {
      return repository.transaction(async (tx) => {
        const customer = await tx.lockUnverifiedCustomerByEmail(email);
        if (!customer) return null;
        const { token, record } = createEmailVerification(now());
        if (!(await tx.insertEmailVerification({ userId: customer.id, ...record }))) return null;
        return { kind: 'email_verification', to: customer.email, name: customer.name, token };
      });
    },

    async requestPasswordRecovery(email: string): Promise<MailTemplateInput | null> {
      const { token, record } = createEmailVerification(now(), PASSWORD_RECOVERY_TTL_MS);
      const account = await repository.transaction((tx) =>
        tx.insertPasswordRecovery({ email, ...record }),
      );
      return account ? { kind: 'password_reset', to: email, name: account.name, token } : null;
    },

    /** Devuelve a quién avisar del cambio (RN-22). Solo se arma si la transacción terminó bien. */
    async resetPassword({
      token,
      newPassword,
    }: ResetPasswordRequest): Promise<PasswordChangedRecipient> {
      const tokenHash = hashOpaqueAuthToken(token);
      const userId = await repository.findPasswordRecoveryUser(tokenHash, now());
      if (!userId) throw new InvalidPasswordRecoveryError();
      const passwordHash = await hashPassword(newPassword);

      return repository.transaction(async (tx) => {
        const account = await tx.lockActiveCustomer(userId);
        if (!account) throw new InvalidPasswordRecoveryError();
        const changedAt = now();
        if (!(await tx.consumePasswordRecovery(userId, tokenHash, changedAt))) {
          throw new InvalidPasswordRecoveryError();
        }
        await tx.changePassword(userId, passwordHash, changedAt);
        // RN-22: abrir el enlace de recuperación también verifica un email pendiente.
        await tx.verifyIfUnverified(userId, changedAt);
        await tx.invalidatePasswordRecoveries(userId, changedAt);
        await tx.revokeSessions(userId, changedAt);
        // RN-22: la recuperación cierra todas las sesiones (`revokeSessions`, arriba).
        return { email: account.email, name: account.name, changedAt, sessionsClosed: 'all' };
      });
    },

    async prepareOwnerWelcome(
      userId: string,
      merchantName: string,
    ): Promise<MailTemplateInput | null> {
      return repository.transaction(async (tx) => {
        const account = await tx.lockCustomerForResend(userId);
        if (!account) return null;
        return prepareOwnerWelcomeMail(tx, account, merchantName, now());
      });
    },

    /** RN-22: devuelve el email para que la web inicie sesión con la contraseña recién elegida. */
    async verifyEmail({ token, newPassword }: VerifyEmailRequest): Promise<VerifyEmailResponse> {
      const tokenHash = hashOpaqueAuthToken(token);
      const userId = await repository.findEmailVerificationUser(tokenHash, now());
      if (!userId) throw new InvalidEmailVerificationError();
      const passwordHash = await hashPassword(newPassword);

      return repository.transaction(async (tx) => {
        // RN-22: una sola transición por cuenta, incluso si dos enlaces vigentes compiten.
        const account = await tx.lockUnverifiedCustomer(userId);
        if (!account) throw new InvalidEmailVerificationError();
        const verifiedAt = now();
        if (!(await tx.consumeEmailVerification(userId, tokenHash, verifiedAt))) {
          throw new InvalidEmailVerificationError();
        }
        await tx.verifyCustomer({ userId, passwordHash, verifiedAt });
        await tx.invalidatePasswordRecoveries(userId, verifiedAt);
        await tx.revokeSessions(userId, verifiedAt);
        return { email: account.email };
      });
    },
  };
}

/** Datos para avisar por mail que la contraseña cambió (`password_changed`, #433). */
export type PasswordChangedRecipient = {
  email: string;
  name: string;
  changedAt: Date;
  sessionsClosed: 'all' | 'others' | 'none';
};

export type AuthService = ReturnType<typeof createAuthService>;
