import { DEMO_ROLES } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type { AccessTokenPrincipal } from '../../lib/access-token.ts';
import type { AuthSessionsRepository, AuthSessionTransaction } from './auth-sessions.repository.ts';
import { createAuthSessionsService } from './auth-sessions.service.ts';
import { hashOpaqueAuthToken } from './auth-token.ts';

const now = new Date('2026-12-04T14:00:00.000Z');
const user = {
  id: '5acf62c6-bad3-4b52-88d1-50214def5e54',
  role: 'customer',
  emailVerifiedAt: null,
  passwordHash: 'hash de prueba',
} as const;
const credentials = { email: 'usuario@example.test', password: 'frase de prueba' };
const refreshToken = 'a'.repeat(43);
const session = {
  id: '956d6024-eda4-4f9b-bec7-295b56cf157b',
  familyId: 'a75bfaa3-fda9-4873-8377-ef5446611141',
  expiresAt: new Date('2026-12-06T14:00:00.000Z'),
  usedAt: null,
  revokedAt: null,
};

function setup({
  demoMode,
  disableTokenSigning = false,
}: {
  demoMode?: boolean;
  disableTokenSigning?: boolean;
} = {}) {
  const tx = {
    lockActiveUser: vi.fn<AuthSessionTransaction['lockActiveUser']>().mockResolvedValue(user),
    findSession: vi.fn<AuthSessionTransaction['findSession']>().mockResolvedValue(session),
    insertSession: vi.fn<AuthSessionTransaction['insertSession']>().mockResolvedValue(undefined),
    consumeSession: vi.fn<AuthSessionTransaction['consumeSession']>().mockResolvedValue(true),
    revokeFamily: vi.fn<AuthSessionTransaction['revokeFamily']>().mockResolvedValue(undefined),
  };
  const findActiveUserByEmail = vi
    .fn<AuthSessionsRepository['findActiveUserByEmail']>()
    .mockResolvedValue(user);
  const findUserIdByRefreshHash = vi
    .fn<AuthSessionsRepository['findUserIdByRefreshHash']>()
    .mockResolvedValue(user.id);
  const verifyPassword = vi
    .fn<(hash: string, password: string) => Promise<boolean>>()
    .mockResolvedValue(true);
  const signAccessToken = vi
    .fn<(principal: AccessTokenPrincipal) => Promise<string>>()
    .mockResolvedValue('access-de-prueba');
  const logger = { warn: vi.fn() };
  const service = createAuthSessionsService({
    repository: { transaction: (run) => run(tx), findActiveUserByEmail, findUserIdByRefreshHash },
    signAccessToken: disableTokenSigning ? undefined : signAccessToken,
    refreshTokenTtlDays: 7,
    logger,
    now: () => now,
    verifyPassword,
    ...(demoMode !== undefined && { demoMode }),
  });
  return {
    service,
    tx,
    findActiveUserByEmail,
    verifyPassword,
    signAccessToken,
    logger,
  };
}

describe('servicio de sesiones', () => {
  it('guarda el User-Agent recortado a 512 caracteres (#382)', async () => {
    const { service, tx } = setup();

    await service.login(credentials, 'x'.repeat(600));

    expect(tx.insertSession.mock.calls[0]?.[0].userAgent).toHaveLength(512);
  });

  it('guarda el User-Agent también al renovar (#382)', async () => {
    const { service, tx } = setup();

    await service.refresh('a'.repeat(43), 'navegador renovado');

    expect(tx.insertSession.mock.calls[0]?.[0].userAgent).toBe('navegador renovado');
  });

  it('guarda el User-Agent en el acceso de demo (#382)', async () => {
    const { service, tx } = setup({ demoMode: true });

    await service.demoLogin({ role: 'customer' }, 'navegador de demo');

    expect(tx.insertSession.mock.calls[0]?.[0].userAgent).toBe('navegador de demo');
  });

  it('rn22 permite iniciar sesión sin verificar y guarda el hash con plazo de siete días', async () => {
    const { service, tx, signAccessToken } = setup();
    const result = await service.login(credentials);

    expect(signAccessToken).toHaveBeenCalledExactlyOnceWith({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
      familyId: tx.insertSession.mock.calls[0]?.[0].familyId,
    });
    expect(result.expiresAt).toEqual(new Date('2026-12-11T14:00:00.000Z'));
    expect(tx.insertSession).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        userId: user.id,
        refreshTokenHash: hashOpaqueAuthToken(result.refreshToken),
        expiresAt: result.expiresAt,
      }),
    );
  });

  it('ejecuta una comparación Argon2id ficticia para un email inexistente', async () => {
    const { service, tx, findActiveUserByEmail, verifyPassword } = setup();
    findActiveUserByEmail.mockResolvedValueOnce(undefined);

    await expect(service.login(credentials)).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(verifyPassword).toHaveBeenCalledExactlyOnceWith(
      expect.stringMatching(/^\$argon2id\$/),
      credentials.password,
    );
    expect(tx.insertSession).not.toHaveBeenCalled();
  });

  it('rn22 rechaza el login si cambia el hash antes de adquirir el bloqueo del usuario', async () => {
    const { service, tx } = setup();
    tx.lockActiveUser.mockResolvedValueOnce({ ...user, passwordHash: 'nuevo hash' });

    await expect(service.login(credentials)).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(tx.insertSession).not.toHaveBeenCalled();
  });

  it('consume el refresh anterior y conserva la familia y el vencimiento', async () => {
    const { service, tx } = setup();
    const result = await service.refresh(refreshToken);
    expect(tx.consumeSession).toHaveBeenCalledExactlyOnceWith(session.id, now);
    expect(tx.insertSession).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        familyId: session.familyId,
        expiresAt: session.expiresAt,
        refreshTokenHash: hashOpaqueAuthToken(result.refreshToken),
      }),
    );
  });

  it('revoca la familia del refresh presentado al cerrar sesión', async () => {
    const { service, tx } = setup();
    await service.logout(refreshToken);
    expect(tx.revokeFamily).toHaveBeenCalledExactlyOnceWith(user.id, session.familyId, now);
  });

  it('rechaza el acceso de demo si demoMode está apagado u omitido (#290)', async () => {
    const { service, findActiveUserByEmail, tx } = setup();
    await expect(service.demoLogin({ role: 'customer' })).rejects.toMatchObject({
      code: 'demo_disabled',
    });

    const disabled = setup({ demoMode: false });
    await expect(disabled.service.demoLogin({ role: 'owner' })).rejects.toMatchObject({
      code: 'demo_disabled',
    });
    expect(findActiveUserByEmail).not.toHaveBeenCalled();
    expect(tx.insertSession).not.toHaveBeenCalled();
  });

  it.each([
    ['customer', 'ana@cartio-demo.invalid', 'customer'],
    ['staff', 'bruno@cartio-demo.invalid', 'customer'],
    ['owner', 'carla@cartio-demo.invalid', 'customer'],
  ] as const)(
    'resuelve el rol %s al correo fijo %s sin verificar contraseña (#290)',
    async (role, expectedEmail, expectedGlobalRole) => {
      const { service, tx, findActiveUserByEmail, verifyPassword, signAccessToken } = setup({
        demoMode: true,
      });
      const demoUser = { ...user, role: expectedGlobalRole, emailVerifiedAt: now };
      findActiveUserByEmail.mockResolvedValueOnce(demoUser);
      tx.lockActiveUser.mockResolvedValueOnce(demoUser);

      const result = await service.demoLogin({ role });

      expect(findActiveUserByEmail).toHaveBeenCalledExactlyOnceWith(expectedEmail);
      expect(verifyPassword).not.toHaveBeenCalled();
      expect(signAccessToken).toHaveBeenCalledExactlyOnceWith({
        userId: demoUser.id,
        role: expectedGlobalRole,
        emailVerified: true,
        familyId: tx.insertSession.mock.calls[0]?.[0].familyId,
      });
      expect(result.expiresAt).toEqual(new Date('2026-12-11T14:00:00.000Z'));
      expect(tx.insertSession).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          userId: demoUser.id,
          refreshTokenHash: hashOpaqueAuthToken(result.refreshToken),
        }),
      );
    },
  );

  it('rn23 y rn27 rechazan con demo_account_unavailable si falta el usuario o se cruza el rol global (#290)', async () => {
    const missing = setup({ demoMode: true });
    missing.findActiveUserByEmail.mockResolvedValueOnce(undefined);
    await expect(missing.service.demoLogin({ role: 'customer' })).rejects.toMatchObject({
      code: 'demo_account_unavailable',
    });

    const vanished = setup({ demoMode: true });
    vanished.tx.lockActiveUser.mockResolvedValueOnce(undefined);
    await expect(vanished.service.demoLogin({ role: 'staff' })).rejects.toMatchObject({
      code: 'demo_account_unavailable',
    });

    const adminUser = { ...user, role: 'admin' as const, emailVerifiedAt: now };
    for (const demoRole of ['customer', 'staff', 'owner'] as const) {
      const wrongCustomerRole = setup({ demoMode: true });
      wrongCustomerRole.findActiveUserByEmail.mockResolvedValueOnce(adminUser);
      wrongCustomerRole.tx.lockActiveUser.mockResolvedValueOnce(adminUser);
      await expect(wrongCustomerRole.service.demoLogin({ role: demoRole })).rejects.toMatchObject({
        code: 'demo_account_unavailable',
      });
      expect(wrongCustomerRole.tx.insertSession).not.toHaveBeenCalled();
    }
  });

  it('rn27 el acceso de demo nunca emite una sesión de admin', async () => {
    const { service, tx, findActiveUserByEmail } = setup({ demoMode: true });
    const adminUser = { ...user, role: 'admin' as const, emailVerifiedAt: now };
    findActiveUserByEmail.mockResolvedValue(adminUser);
    tx.lockActiveUser.mockResolvedValue(adminUser);

    for (const role of DEMO_ROLES) {
      await expect(service.demoLogin({ role })).rejects.toMatchObject({
        code: 'demo_account_unavailable',
      });
    }
    expect(tx.insertSession).not.toHaveBeenCalled();
  });

  it('rn22 emite emailVerified en false si la cuenta de demo no tiene email verificado (#290)', async () => {
    const { service, signAccessToken } = setup({ demoMode: true });
    await service.demoLogin({ role: 'customer' });
    expect(signAccessToken).toHaveBeenCalledWith(expect.objectContaining({ emailVerified: false }));
  });

  it('rechaza con sessions_not_configured si falta signAccessToken en demoLogin (#290)', async () => {
    const { service } = setup({ demoMode: true, disableTokenSigning: true });
    await expect(service.demoLogin({ role: 'customer' })).rejects.toMatchObject({
      code: 'sessions_not_configured',
    });
  });
});
