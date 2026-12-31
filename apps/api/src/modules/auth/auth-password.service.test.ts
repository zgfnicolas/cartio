import { describe, expect, it, vi } from 'vitest';
import type { PasswordRepository, PasswordTransaction } from './auth-password.repository.ts';
import { createPasswordService, PasswordChangeError } from './auth-password.service.ts';

const now = new Date('2026-12-31T17:05:00.000Z');
const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
const familyId = '0f3c2a1e-0000-4000-8000-000000000001';
const credentials = { email: 'ana@example.test', name: 'Ana', passwordHash: 'hash:actual' };
const input = {
  userId,
  familyId,
  currentPassword: 'actual',
  newPassword: 'una frase nueva larga',
  signOutOtherSessions: true,
};

function setup({ demoMode = false, email = credentials.email } = {}) {
  const transaction = {
    lockActiveUser: vi
      .fn<PasswordTransaction['lockActiveUser']>()
      .mockResolvedValue({ passwordHash: credentials.passwordHash }),
    hasActiveFamily: vi.fn<PasswordTransaction['hasActiveFamily']>().mockResolvedValue(true),
    changePassword: vi.fn<PasswordTransaction['changePassword']>().mockResolvedValue(),
    invalidatePasswordRecoveries: vi
      .fn<PasswordTransaction['invalidatePasswordRecoveries']>()
      .mockResolvedValue(),
    revokeOtherFamilies: vi.fn<PasswordTransaction['revokeOtherFamilies']>().mockResolvedValue(),
  };
  const findCredentials = vi
    .fn<PasswordRepository['findCredentials']>()
    .mockResolvedValue({ ...credentials, email });
  const repository: PasswordRepository = {
    findCredentials,
    transaction: (run) => run(transaction),
  };
  const hashPassword = vi.fn((password: string) => Promise.resolve(`hash:${password}`));
  const verifyPassword = vi.fn((hash: string, password: string) =>
    Promise.resolve(hash === `hash:${password}`),
  );
  const service = createPasswordService({
    repository,
    now: () => now,
    demoMode,
    hashPassword,
    verifyPassword,
  });
  return { service, transaction, findCredentials, hashPassword };
}

const failsWith = (code: string) => (error: unknown) =>
  error instanceof PasswordChangeError && error.code === code;

describe('servicio de cambio de contraseña (RN-46)', () => {
  it('rn46 cambia la contraseña con la actual correcta y anula las recuperaciones', async () => {
    const { service, transaction } = setup();

    await expect(service.changePassword(input)).resolves.toEqual({
      email: credentials.email,
      name: 'Ana',
      changedAt: now,
      sessionsClosed: 'others',
    });

    expect(transaction.changePassword).toHaveBeenCalledExactlyOnceWith(
      userId,
      `hash:${input.newPassword}`,
      now,
    );
    expect(transaction.invalidatePasswordRecoveries).toHaveBeenCalledExactlyOnceWith(userId, now);
  });

  it('rn46 cierra las otras sesiones y conserva la actual cuando se pide', async () => {
    const { service, transaction } = setup();
    await service.changePassword(input);
    expect(transaction.revokeOtherFamilies).toHaveBeenCalledExactlyOnceWith(userId, familyId, now);
  });

  it('rn46 no cierra sesiones cuando no se pide y avisa que siguen abiertas', async () => {
    const { service, transaction } = setup();
    await expect(
      service.changePassword({ ...input, signOutOtherSessions: false }),
    ).resolves.toMatchObject({ sessionsClosed: 'none' });
    expect(transaction.revokeOtherFamilies).not.toHaveBeenCalled();
  });

  it('rn46 rechaza la actual incorrecta sin cambiar nada', async () => {
    const { service, transaction, hashPassword } = setup();
    await expect(service.changePassword({ ...input, currentPassword: 'otra' })).rejects.toSatisfy(
      failsWith('invalid_password'),
    );
    expect(hashPassword).not.toHaveBeenCalled();
    expect(transaction.changePassword).not.toHaveBeenCalled();
  });

  it('rn46 rechaza una nueva igual a la actual', async () => {
    const { service, transaction } = setup();
    await expect(service.changePassword({ ...input, newPassword: 'actual' })).rejects.toSatisfy(
      failsWith('password_unchanged'),
    );
    expect(transaction.changePassword).not.toHaveBeenCalled();
  });

  it('rn46 bloquea las cuentas de demo con el modo demo activo y no con el apagado', async () => {
    const demoEmail = 'ana@cartio-demo.invalid';
    const locked = setup({ demoMode: true, email: demoEmail });
    await expect(locked.service.changePassword(input)).rejects.toSatisfy(
      failsWith('demo_account_locked'),
    );
    expect(locked.transaction.changePassword).not.toHaveBeenCalled();

    const open = setup({ demoMode: false, email: demoEmail });
    await expect(open.service.changePassword(input)).resolves.toMatchObject({ email: demoEmail });
  });

  it('rn46 falla si la contraseña cambió entre la verificación y la transacción', async () => {
    const { service, transaction } = setup();
    transaction.lockActiveUser.mockResolvedValueOnce({ passwordHash: 'hash:otra-distinta' });
    await expect(service.changePassword(input)).rejects.toSatisfy(failsWith('invalid_password'));
    expect(transaction.changePassword).not.toHaveBeenCalled();
  });

  it('rn46 falla si la sesión actual se cerró mientras tanto', async () => {
    const { service, transaction } = setup();
    transaction.hasActiveFamily.mockResolvedValueOnce(false);
    await expect(service.changePassword(input)).rejects.toSatisfy(failsWith('unauthenticated'));
    expect(transaction.changePassword).not.toHaveBeenCalled();
  });

  it('rn46 sin familia de sesión no cierra "las otras" porque serían todas', async () => {
    const { service, transaction } = setup();
    await expect(service.changePassword({ ...input, familyId: undefined })).rejects.toSatisfy(
      failsWith('unauthenticated'),
    );
    expect(transaction.changePassword).not.toHaveBeenCalled();
    await expect(
      service.changePassword({ ...input, familyId: undefined, signOutOtherSessions: false }),
    ).resolves.toMatchObject({ sessionsClosed: 'none' });
  });

  it('rn46 un usuario dado de baja entre medio no puede cambiarla', async () => {
    const { service, findCredentials, transaction } = setup();
    findCredentials.mockResolvedValueOnce(undefined);
    await expect(service.changePassword(input)).rejects.toSatisfy(failsWith('unauthenticated'));
    transaction.lockActiveUser.mockResolvedValueOnce(undefined);
    await expect(service.changePassword(input)).rejects.toSatisfy(failsWith('unauthenticated'));
  });
});
