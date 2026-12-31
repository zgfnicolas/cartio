import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { AuthRepository } from './auth.repository.ts';
import {
  createAuthService,
  InvalidEmailVerificationError,
  InvalidPasswordRecoveryError,
  InvalidVerificationRequesterError,
} from './auth.service.ts';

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
    insertEmailVerification: vi
      .fn<Transaction['insertEmailVerification']>()
      .mockResolvedValue(true),
    lockUnverifiedCustomer: vi.fn<Transaction['lockUnverifiedCustomer']>().mockResolvedValue(true),
    lockCustomerForResend: vi.fn<Transaction['lockCustomerForResend']>().mockResolvedValue({
      id: userId,
      name: registration.name,
      email: registration.email,
    }),
    consumeEmailVerification: vi
      .fn<Transaction['consumeEmailVerification']>()
      .mockResolvedValue(true),
    verifyCustomer: vi.fn<Transaction['verifyCustomer']>().mockResolvedValue(),
    revokeSessions: vi.fn<Transaction['revokeSessions']>().mockResolvedValue(),
    insertPasswordRecovery: vi
      .fn<Transaction['insertPasswordRecovery']>()
      .mockResolvedValue({ name: registration.name }),
    lockActiveCustomer: vi
      .fn<Transaction['lockActiveCustomer']>()
      .mockResolvedValue({ email: registration.email, name: registration.name }),
    consumePasswordRecovery: vi
      .fn<Transaction['consumePasswordRecovery']>()
      .mockResolvedValue(true),
    changePassword: vi.fn<Transaction['changePassword']>().mockResolvedValue(),
    invalidatePasswordRecoveries: vi
      .fn<Transaction['invalidatePasswordRecoveries']>()
      .mockResolvedValue(),
  };
  const repository: AuthRepository = {
    transaction: (run) => run(transaction),
    findActivePrincipal: vi.fn<AuthRepository['findActivePrincipal']>(),
    findPasswordRecoveryUser: vi
      .fn<AuthRepository['findPasswordRecoveryUser']>()
      .mockResolvedValue(userId),
    findEmailVerificationUser: vi
      .fn<AuthRepository['findEmailVerificationUser']>()
      .mockResolvedValue(userId),
  };
  const service = createAuthService({ repository, now: () => now, hashPassword });
  return { service, transaction, hashPassword };
}

describe('servicio de registro y verificación', () => {
  it('rn22 reenvía al email del usuario vigente después de consumir su cupo', async () => {
    const { service, transaction } = setup();
    const consumeQuota = vi.fn();
    const mail = await service.resendVerification(userId, consumeQuota);

    expect(consumeQuota).toHaveBeenCalledExactlyOnceWith(registration.email);
    expect(mail).toMatchObject({ kind: 'email_verification', to: registration.email });
    expect(transaction.insertEmailVerification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId,
        createdAt: now,
        expiresAt: new Date('2026-12-05T14:00:00.000Z'),
      }),
    );
  });

  it('rn22 un usuario ya verificado no recibe otro token de verificación', async () => {
    const { service, transaction } = setup();
    transaction.insertEmailVerification.mockResolvedValueOnce(false);
    const consumeQuota = vi.fn();

    await expect(service.resendVerification(userId, consumeQuota)).resolves.toBeNull();
    expect(consumeQuota).toHaveBeenCalledExactlyOnceWith(registration.email);
    expect(transaction.insertEmailVerification).toHaveBeenCalledOnce();
  });

  it('rn23 rechaza el reenvío si el usuario deja de estar activo antes del bloqueo', async () => {
    const { service, transaction } = setup();
    transaction.lockCustomerForResend.mockResolvedValueOnce(undefined);
    const consumeQuota = vi.fn();

    await expect(service.resendVerification(userId, consumeQuota)).rejects.toBeInstanceOf(
      InvalidVerificationRequesterError,
    );
    expect(consumeQuota).not.toHaveBeenCalled();
    expect(transaction.insertEmailVerification).not.toHaveBeenCalled();
  });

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

describe('recuperación de contraseña y bienvenida', () => {
  it('rn22 guarda solo el hash del enlace de recuperación y lo hace vencer en una hora', async () => {
    const { service, transaction } = setup();
    const mail = await service.requestPasswordRecovery(registration.email);
    if (mail?.kind !== 'password_reset') throw new Error('Falta el correo de recuperación');
    expect(transaction.insertPasswordRecovery).toHaveBeenCalledExactlyOnceWith({
      email: registration.email,
      tokenHash: createHash('sha256').update(mail.token).digest('hex'),
      createdAt: now,
      expiresAt: new Date('2026-12-04T15:00:00.000Z'),
    });
    transaction.insertPasswordRecovery.mockResolvedValueOnce(undefined);
    await expect(service.requestPasswordRecovery('ausente@example.test')).resolves.toBeNull();
  });

  it('rn22 cambia la contraseña, invalida los demás enlaces y revoca las sesiones al consumir el token', async () => {
    const { service, transaction } = setup();
    const input = { token: 'a'.repeat(43), newPassword: 'frase recuperada de prueba' };
    await service.resetPassword(input);
    expect(transaction.changePassword).toHaveBeenCalledExactlyOnceWith(
      userId,
      `hash:${input.newPassword}`,
      now,
    );
    expect(transaction.invalidatePasswordRecoveries).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(transaction.revokeSessions).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(transaction.verifyCustomer).not.toHaveBeenCalled();
    transaction.consumePasswordRecovery.mockResolvedValueOnce(false);
    await expect(service.resetPassword(input)).rejects.toBeInstanceOf(InvalidPasswordRecoveryError);
    expect(transaction.changePassword).toHaveBeenCalledOnce();
  });

  it('rn22 resetPassword devuelve a quién avisar del cambio solo después de consumir el enlace', async () => {
    const { service, transaction } = setup();
    const input = { token: 'a'.repeat(43), newPassword: 'frase recuperada de prueba' };
    await expect(service.resetPassword(input)).resolves.toEqual({
      email: registration.email,
      name: registration.name,
      changedAt: now,
      sessionsClosed: 'all',
    });

    transaction.consumePasswordRecovery.mockResolvedValueOnce(false);
    await expect(service.resetPassword(input)).rejects.toBeInstanceOf(InvalidPasswordRecoveryError);
    transaction.lockActiveCustomer.mockResolvedValueOnce(undefined);
    await expect(service.resetPassword(input)).rejects.toBeInstanceOf(InvalidPasswordRecoveryError);
  });

  it('rn20 entrega un enlace de verificación de 24 horas solo al dueño sin verificar', async () => {
    const { service, transaction } = setup();
    await expect(service.prepareOwnerWelcome(userId, 'Café Cartio')).resolves.toMatchObject({
      kind: 'owner_welcome',
      to: registration.email,
      merchantName: 'Café Cartio',
    });
    expect(transaction.insertEmailVerification).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId,
        expiresAt: new Date('2026-12-05T14:00:00.000Z'),
      }),
    );
    transaction.insertEmailVerification.mockResolvedValueOnce(false);
    await expect(service.prepareOwnerWelcome(userId, 'Café Cartio')).resolves.toBeNull();
  });
});
