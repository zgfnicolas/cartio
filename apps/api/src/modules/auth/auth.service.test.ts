import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { AuthRepository } from './auth.repository.ts';
import { createAuthService, InvalidEmailVerificationError } from './auth.service.ts';

const now = new Date('2026-12-04T14:00:00.000Z');
const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
const registration = {
  name: 'Juan Pérez',
  email: 'juan@example.test',
  password: 'frase de registro',
  termsAccepted: true,
} as const;

function setup() {
  const hashPassword = vi.fn((password: string) => Promise.resolve(`hash:${password}`));
  type Transaction = Parameters<Parameters<AuthRepository['transaction']>[0]>[0];
  const transaction = {
    insertCustomer: vi.fn<Transaction['insertCustomer']>().mockResolvedValue({ id: userId }),
    findRegisteredName: vi.fn<Transaction['findRegisteredName']>().mockResolvedValue('Juan'),
    insertEmailVerification: vi.fn<Transaction['insertEmailVerification']>().mockResolvedValue(),
    lockUnverifiedCustomer: vi.fn<Transaction['lockUnverifiedCustomer']>().mockResolvedValue(true),
    consumeEmailVerification: vi
      .fn<Transaction['consumeEmailVerification']>()
      .mockResolvedValue(true),
    verifyCustomer: vi.fn<Transaction['verifyCustomer']>().mockResolvedValue(),
    revokeSessions: vi.fn<Transaction['revokeSessions']>().mockResolvedValue(),
  };
  const repository: AuthRepository = {
    transaction: (run) => run(transaction),
    findEmailVerificationUser: vi
      .fn<AuthRepository['findEmailVerificationUser']>()
      .mockResolvedValue(userId),
  };
  const service = createAuthService({ repository, now: () => now, hashPassword });
  return { service, transaction, hashPassword };
}

describe('servicio de registro y verificación', () => {
  it('hu01 guarda los términos y el hash del enlace, con un vencimiento de 24 horas', async () => {
    const { service, transaction } = setup();
    const mail = await service.register(registration);
    if (mail.kind !== 'email_verification') throw new Error('Falta el enlace de verificación');

    expect(transaction.insertCustomer).toHaveBeenCalledWith({
      name: registration.name,
      email: registration.email,
      passwordHash: `hash:${registration.password}`,
      registeredAt: now,
    });
    expect(transaction.insertEmailVerification).toHaveBeenCalledWith({
      userId,
      tokenHash: createHash('sha256').update(mail.token).digest('hex'),
      createdAt: now,
      expiresAt: new Date('2026-12-05T14:00:00.000Z'),
    });
  });

  it('hu01 hashea también si el email está registrado y usa el nombre de la cuenta existente', async () => {
    const { service, transaction, hashPassword } = setup();
    transaction.insertCustomer.mockResolvedValueOnce(undefined);

    await expect(service.register(registration)).resolves.toEqual({
      kind: 'registration_attempt',
      to: registration.email,
      name: 'Juan',
    });
    expect(hashPassword).toHaveBeenCalledExactlyOnceWith(registration.password);
    expect(transaction.insertEmailVerification).not.toHaveBeenCalled();
  });

  it('rn22 cambia la contraseña y revoca las sesiones al consumir el enlace', async () => {
    const { service, transaction } = setup();
    const newPassword = 'frase elegida al confirmar';
    await service.verifyEmail({ token: 'a'.repeat(43), newPassword });

    expect(transaction.verifyCustomer).toHaveBeenCalledExactlyOnceWith({
      userId,
      passwordHash: `hash:${newPassword}`,
      verifiedAt: now,
    });
    expect(transaction.revokeSessions).toHaveBeenCalledExactlyOnceWith(userId, now);
  });

  it('rn22 conserva la cuenta si el enlace deja de estar disponible antes del consumo', async () => {
    const { service, transaction } = setup();
    transaction.consumeEmailVerification.mockResolvedValueOnce(false);

    await expect(
      service.verifyEmail({ token: 'a'.repeat(43), newPassword: 'frase válida' }),
    ).rejects.toBeInstanceOf(InvalidEmailVerificationError);
    expect(transaction.verifyCustomer).not.toHaveBeenCalled();
    expect(transaction.revokeSessions).not.toHaveBeenCalled();
  });
});
