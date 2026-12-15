import { describe, expect, it, vi } from 'vitest';
import { OwnerAccountError, type OwnerAccountService } from '../auth/auth.service.ts';
import type { RedemptionCancellationService } from '../redemptions/redemptions-cancellation.service.ts';
import type {
  AdminMerchantReadRepository,
  AdminMerchantTransaction,
} from './admin-merchants.repository.ts';
import { AdminMerchantError, createAdminMerchantService } from './admin-merchants.service.ts';

const adminId = '11111111-1111-4111-8111-111111111111';
const merchantId = '22222222-2222-4222-8222-222222222222';
const oldOwnerId = '33333333-3333-4333-8333-333333333333';
const newOwnerId = '44444444-4444-4444-8444-444444444444';
const now = new Date('2026-12-06T12:00:00Z');

const baseDetail = {
  id: merchantId,
  slug: 'cafe-aurora',
  name: 'Café Aurora',
  typeSlug: 'cafe',
  description: null,
  address: 'Junín 1234',
  location: { x: -58.83, y: -27.47 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  logoPath: null,
  coverPath: null,
  active: true,
  stampExpirationDays: 180,
  owner: { id: oldOwnerId, name: 'Dueña', email: 'duena@example.test' },
  openingHours: [{ dayOfWeek: 1, opensAt: '08:00:00', closesAt: '20:00:00' }],
  createdAt: now,
  updatedAt: now,
};

function setup() {
  const merchants = {
    hasMerchantType: vi.fn<AdminMerchantTransaction['hasMerchantType']>().mockResolvedValue(true),
    insertMerchant: vi.fn<AdminMerchantTransaction['insertMerchant']>(),
    insertOpeningHours: vi.fn<AdminMerchantTransaction['insertOpeningHours']>(),
    insertStampProgram: vi.fn<AdminMerchantTransaction['insertStampProgram']>(),
    assignOwner: vi.fn<AdminMerchantTransaction['assignOwner']>(),
    lockMerchant: vi
      .fn<AdminMerchantTransaction['lockMerchant']>()
      .mockResolvedValue({ id: merchantId, active: true }),
    updateMerchant: vi
      .fn<AdminMerchantTransaction['updateMerchant']>()
      .mockResolvedValue(undefined),
    lockTargetOwnerByEmail: vi
      .fn<AdminMerchantTransaction['lockTargetOwnerByEmail']>()
      .mockResolvedValue({
        id: newOwnerId,
        role: 'customer',
        emailVerifiedAt: now,
        deactivatedAt: null,
      }),
    lockOwnerMembership: vi
      .fn<AdminMerchantTransaction['lockOwnerMembership']>()
      .mockResolvedValue({ userId: oldOwnerId }),
    removeOwnerMembership: vi
      .fn<AdminMerchantTransaction['removeOwnerMembership']>()
      .mockResolvedValue(undefined),
    promoteOrAssignOwner: vi
      .fn<AdminMerchantTransaction['promoteOrAssignOwner']>()
      .mockResolvedValue(undefined),
    setMerchantActive: vi
      .fn<AdminMerchantTransaction['setMerchantActive']>()
      .mockResolvedValue(undefined),
    findDetailById: vi
      .fn<AdminMerchantTransaction['findDetailById']>()
      .mockResolvedValue(baseDetail),
  } satisfies AdminMerchantTransaction;

  const redemptions = {
    cancelForNewMember: vi
      .fn<RedemptionCancellationService['cancelForNewMember']>()
      .mockResolvedValue([]),
    cancelForDeactivatedMerchant: vi
      .fn<RedemptionCancellationService['cancelForDeactivatedMerchant']>()
      .mockResolvedValue([
        { id: 'r-1', merchantId, customerId: 'c-1' },
        { id: 'r-2', merchantId, customerId: 'c-2' },
      ]),
  };

  const repository = {
    list: vi.fn<AdminMerchantReadRepository['list']>().mockResolvedValue([]),
    counts: vi
      .fn<AdminMerchantReadRepository['counts']>()
      .mockResolvedValue({ active: 1, inactive: 1 }),
    findById: vi.fn<AdminMerchantReadRepository['findById']>().mockResolvedValue(baseDetail),
  } satisfies AdminMerchantReadRepository;

  const logger = { info: vi.fn() };
  const owners = { prepareOwner: vi.fn() } as unknown as OwnerAccountService;

  const service = createAdminMerchantService(
    (operation) => operation({ merchants, owners, redemptions }),
    {
      repository,
      storage: { publicUrl: (path) => `https://storage.test/${path}` },
      logger,
      now: () => now,
    },
  );

  return { service, merchants, redemptions, repository, logger };
}

describe('administración de comercios', () => {
  it('hu26 lista comercios con paginación por cursor y rechaza un cursor inválido', async () => {
    const { service, repository } = setup();
    repository.list.mockResolvedValueOnce([
      {
        id: merchantId,
        slug: 'cafe-aurora',
        name: 'Café Aurora',
        typeSlug: 'cafe',
        address: 'Junín 1234',
        priceRange: 2,
        active: false,
        owner: { id: oldOwnerId, name: 'Dueña', email: 'duena@example.test' },
        createdAt: now,
        updatedAt: now,
      },
      {
        id: '55555555-5555-4555-8555-555555555555',
        slug: 'otro-cafe',
        name: 'Otro Café',
        typeSlug: 'cafe',
        address: 'Salta 456',
        priceRange: 1,
        active: true,
        owner: null,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const page = await service.list({ limit: 1 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.active).toBe(false);
    expect(page.nextCursor).toBeTypeOf('string');
    expect(page.counts).toEqual({ active: 1, inactive: 1 });
    expect(repository.counts).toHaveBeenCalledWith(undefined);

    await expect(service.list({ limit: 20, cursor: 'no-valido' })).rejects.toMatchObject({
      code: 'invalid_cursor',
    });
  });

  it('rn27 y rn20 rechazan transferir a un admin, a una cuenta no disponible o al mismo dueño', async () => {
    const { service, merchants, redemptions, logger } = setup();

    merchants.lockTargetOwnerByEmail.mockResolvedValueOnce({
      id: newOwnerId,
      role: 'admin',
      emailVerifiedAt: now,
      deactivatedAt: null,
    });
    await expect(
      service.transfer(adminId, merchantId, { ownerEmail: 'admin@example.test' }),
    ).rejects.toBeInstanceOf(OwnerAccountError);

    merchants.lockTargetOwnerByEmail.mockResolvedValueOnce({
      id: newOwnerId,
      role: 'customer',
      emailVerifiedAt: null,
      deactivatedAt: null,
    });
    await expect(
      service.transfer(adminId, merchantId, { ownerEmail: 'sinverif@example.test' }),
    ).rejects.toMatchObject({ code: 'owner_unavailable' });

    merchants.lockTargetOwnerByEmail.mockResolvedValueOnce({
      id: oldOwnerId,
      role: 'customer',
      emailVerifiedAt: now,
      deactivatedAt: null,
    });
    await expect(
      service.transfer(adminId, merchantId, { ownerEmail: 'duena@example.test' }),
    ).rejects.toMatchObject({ code: 'already_merchant_owner' });

    expect(redemptions.cancelForNewMember).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn08 y rn20 transfieren el comercio, quitan al dueño anterior, cancelan canjes pendientes del nuevo dueño y auditan sin emails', async () => {
    const { service, merchants, redemptions, logger } = setup();
    redemptions.cancelForNewMember.mockResolvedValueOnce([
      { id: 'r-transfer', merchantId, customerId: newOwnerId },
    ]);
    await service.transfer(adminId, merchantId, { ownerEmail: 'nueva@example.test' });

    expect(merchants.removeOwnerMembership).toHaveBeenCalledExactlyOnceWith(merchantId, oldOwnerId);
    expect(merchants.promoteOrAssignOwner).toHaveBeenCalledExactlyOnceWith(merchantId, newOwnerId);
    expect(redemptions.cancelForNewMember).toHaveBeenCalledExactlyOnceWith(
      newOwnerId,
      merchantId,
      now,
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'admin.merchant_transferred',
        adminId,
        merchantId,
        previousOwnerId: oldOwnerId,
        newOwnerId,
      },
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: 'r-transfer',
        merchantId,
        customerId: newOwnerId,
        reason: 'member_added',
      },
      expect.any(String),
    );
  });

  it('rn24 desactiva el comercio, cancela canjes pendientes y rechaza repetir el estado', async () => {
    const { service, merchants, redemptions, logger } = setup();
    await service.deactivate(adminId, merchantId);

    expect(merchants.setMerchantActive).toHaveBeenCalledExactlyOnceWith(merchantId, false, now);
    expect(redemptions.cancelForDeactivatedMerchant).toHaveBeenCalledExactlyOnceWith(
      merchantId,
      now,
    );
    expect(logger.info).toHaveBeenCalledTimes(3);
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'admin.merchant_deactivated',
        adminId,
        merchantId,
        cancelledRedemptionsCount: 2,
      },
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: 'r-1',
        merchantId,
        customerId: 'c-1',
        reason: 'merchant_deactivated',
      },
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: 'r-2',
        merchantId,
        customerId: 'c-2',
        reason: 'merchant_deactivated',
      },
      expect.any(String),
    );

    redemptions.cancelForDeactivatedMerchant.mockClear();
    logger.info.mockClear();
    merchants.lockMerchant.mockResolvedValueOnce({ id: merchantId, active: false });
    await expect(service.deactivate(adminId, merchantId)).rejects.toBeInstanceOf(
      AdminMerchantError,
    );
    expect(redemptions.cancelForDeactivatedMerchant).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();

    merchants.findDetailById.mockRejectedValueOnce(new Error('fallo en transacción'));
    await expect(service.deactivate(adminId, merchantId)).rejects.toThrow('fallo en transacción');
    expect(logger.info).not.toHaveBeenCalled();

    merchants.lockMerchant.mockResolvedValueOnce({ id: merchantId, active: true });
    await expect(service.reactivate(adminId, merchantId)).rejects.toMatchObject({
      code: 'merchant_already_active',
    });
  });

  it('hu26 edita el comercio con el reloj inyectado y registra los campos modificados', async () => {
    const { service, merchants, logger } = setup();
    const patch = { name: 'Café Nuevo', priceRange: 3 };
    await service.update(adminId, merchantId, patch);

    expect(merchants.updateMerchant).toHaveBeenCalledExactlyOnceWith(merchantId, patch, now);
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'admin.merchant_updated',
        adminId,
        merchantId,
        fields: ['name', 'priceRange'],
      },
      expect.any(String),
    );
  });
});
