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

function setup() {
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
    signAccessToken,
    refreshTokenTtlDays: 7,
    logger,
    now: () => now,
    verifyPassword,
  });
  return { service, tx, findActiveUserByEmail, verifyPassword, signAccessToken, logger };
}

describe('servicio de sesiones', () => {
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
});
