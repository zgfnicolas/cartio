import { describe, expect, it, vi } from 'vitest';
import type {
  AccountSessionsRepository,
  AccountSessionsTransaction,
} from './auth-account-sessions.repository.ts';
import { createAccountSessionsService } from './auth-account-sessions.service.ts';

const now = new Date('2026-12-04T14:00:00.000Z');
const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
const currentId = 'a75bfaa3-fda9-4873-8377-ef5446611141';
const otherId = '956d6024-eda4-4f9b-bec7-295b56cf157b';
const current = { userId, familyId: currentId };
const demoEmail = 'ana@cartio-demo.invalid';

type Family = Awaited<ReturnType<AccountSessionsRepository['listFamilies']>>[number];

const family = (familyId: string, overrides: Partial<Family> = {}): Family => ({
  familyId,
  startedAt: new Date('2026-12-03T10:00:00.000Z'),
  lastActiveAt: new Date('2026-12-04T10:00:00.000Z'),
  expiresAt: new Date('2026-12-10T10:00:00.000Z'),
  revoked: false,
  userAgent: null,
  ...overrides,
});

function setup({
  email = 'cliente@example.test',
  families = [],
  demoMode = false,
}: { email?: string | null; families?: Family[]; demoMode?: boolean } = {}) {
  const tx = {
    lockActiveUser: vi
      .fn<AccountSessionsTransaction['lockActiveUser']>()
      .mockResolvedValue(email === null ? undefined : { email }),
    hasActiveFamily: vi.fn<AccountSessionsTransaction['hasActiveFamily']>().mockResolvedValue(true),
    revokeActiveFamily: vi
      .fn<AccountSessionsTransaction['revokeActiveFamily']>()
      .mockResolvedValue(true),
    revokeOtherFamilies: vi
      .fn<AccountSessionsTransaction['revokeOtherFamilies']>()
      .mockResolvedValue(undefined),
  };
  const service = createAccountSessionsService({
    repository: {
      transaction: (run) => run(tx),
      findUserEmail: () => Promise.resolve(email ?? undefined),
      listFamilies: () => Promise.resolve(families),
    },
    now: () => now,
    demoMode,
  });
  return { service, tx };
}

describe('servicio de sesiones propias', () => {
  it('pone primero la actual y calcula el estado de cada una', async () => {
    const { service } = setup({
      families: [
        family(otherId),
        family(currentId),
        family('11111111-1111-4111-8111-111111111111', { revoked: true }),
        family('22222222-2222-4222-8222-222222222222', { expiresAt: now }),
      ],
    });

    const { items, sharedAccount } = await service.list(current);

    expect(sharedAccount).toBe(false);
    expect(items.map(({ id, status, current: isCurrent }) => [id, status, isCurrent])).toEqual([
      [currentId, 'active', true],
      [otherId, 'active', false],
      ['11111111-1111-4111-8111-111111111111', 'closed', false],
      ['22222222-2222-4222-8222-222222222222', 'expired', false],
    ]);
  });

  it('acota el historial a las últimas 10 cerradas o vencidas', async () => {
    const closed = Array.from({ length: 12 }, (_, index) =>
      family(`00000000-0000-4000-8000-0000000000${String(index + 10)}`, { revoked: true }),
    );
    const { service } = setup({ families: [family(currentId), ...closed] });

    const { items } = await service.list(current);

    // El repositorio las entrega de la usada más recientemente a la más vieja.
    expect(items.map(({ id }) => id)).toEqual([
      currentId,
      ...closed.slice(0, 10).map(({ familyId }) => familyId),
    ]);
  });

  it('en una cuenta de demo solo muestra la sesión actual', async () => {
    const { service } = setup({
      email: demoEmail,
      demoMode: true,
      families: [family(otherId), family(currentId)],
    });

    const { items, sharedAccount } = await service.list(current);

    expect(sharedAccount).toBe(true);
    expect(items.map(({ id }) => id)).toEqual([currentId]);
  });

  it('sin el modo demo, la cuenta del seed se trata como cualquiera', async () => {
    const { service } = setup({ email: demoEmail, families: [family(otherId), family(currentId)] });

    await expect(service.list(current)).resolves.toMatchObject({ sharedAccount: false });
  });

  it('cierra la sesión pedida solo para el usuario del token', async () => {
    const { service, tx } = setup();

    await service.revoke(current, otherId);

    expect(tx.revokeActiveFamily).toHaveBeenCalledExactlyOnceWith(userId, otherId, now);
  });

  it('responde que no existe si no es propia o ya no está activa', async () => {
    const { service, tx } = setup();
    tx.revokeActiveFamily.mockResolvedValue(false);

    await expect(service.revoke(current, otherId)).rejects.toMatchObject({
      code: 'session_not_found',
    });
  });

  it('en una cuenta de demo no deja cerrar las sesiones de otras personas', async () => {
    const { service, tx } = setup({ email: demoEmail, demoMode: true });

    await expect(service.revoke(current, otherId)).rejects.toMatchObject({
      code: 'session_not_found',
    });
    await expect(service.revokeOthers(current)).rejects.toMatchObject({ code: 'shared_account' });
    expect(tx.revokeActiveFamily).not.toHaveBeenCalled();
    expect(tx.revokeOtherFamilies).not.toHaveBeenCalled();

    await service.revoke(current, currentId);
    expect(tx.revokeActiveFamily).toHaveBeenCalledExactlyOnceWith(userId, currentId, now);
  });

  it('cierra las demás conservando la actual', async () => {
    const { service, tx } = setup();

    await service.revokeOthers(current);

    expect(tx.revokeOtherFamilies).toHaveBeenCalledExactlyOnceWith(userId, currentId, now);
  });

  it('sin saber cuál es la actual no cierra ninguna', async () => {
    const { service, tx } = setup();

    await expect(service.revokeOthers({ userId, familyId: undefined })).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    expect(tx.revokeOtherFamilies).not.toHaveBeenCalled();
  });

  it('una sesión cerrada mientras esperaba el bloqueo ya no puede cerrar otras', async () => {
    const { service, tx } = setup();
    tx.hasActiveFamily.mockResolvedValue(false);

    await expect(service.revoke(current, otherId)).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    await expect(service.revokeOthers(current)).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(tx.hasActiveFamily).toHaveBeenCalledWith(userId, currentId, now);
    expect(tx.revokeActiveFamily).not.toHaveBeenCalled();
    expect(tx.revokeOtherFamilies).not.toHaveBeenCalled();
  });

  it('rn23 rechaza a una cuenta dada de baja', async () => {
    const { service } = setup({ email: null });

    await expect(service.list(current)).rejects.toMatchObject({ code: 'unauthenticated' });
    await expect(service.revoke(current, otherId)).rejects.toMatchObject({
      code: 'unauthenticated',
    });
  });
});
