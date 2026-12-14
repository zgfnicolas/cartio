import { describe, expect, it, vi } from 'vitest';
import type { RedemptionCancellationService } from '../redemptions/redemptions-cancellation.service.ts';
import type { MerchantStaffTransaction } from './merchants-staff.repository.ts';
import {
  createMerchantStaffService,
  StaffAccountUnavailableError,
  StaffMembershipConflictError,
} from './merchants-staff.service.ts';
import { MerchantProfileNotFoundError } from './merchants.service.ts';

const now = new Date('2026-12-12T15:00:00.000Z');
const member = { userId: 'employee-id', name: 'Persona de prueba', email: 'staff@example.test' };

function setup() {
  const staff = {
    lockOwnedMerchant: vi
      .fn<MerchantStaffTransaction['lockOwnedMerchant']>()
      .mockResolvedValue({ logoPath: null, coverPath: null }),
    lockOwnerAndCandidate: vi
      .fn<MerchantStaffTransaction['lockOwnerAndCandidate']>()
      .mockResolvedValue({ candidate: member }),
    addStaff: vi
      .fn<MerchantStaffTransaction['addStaff']>()
      .mockResolvedValue({ userId: member.userId, since: now }),
    listStaff: vi
      .fn<MerchantStaffTransaction['listStaff']>()
      .mockResolvedValue([{ ...member, since: now }]),
    removeStaff: vi
      .fn<MerchantStaffTransaction['removeStaff']>()
      .mockResolvedValue({ userId: member.userId }),
  };
  const redemptions = {
    cancelForNewMember: vi
      .fn<RedemptionCancellationService['cancelForNewMember']>()
      .mockResolvedValue([]),
  };
  const consumeLookupQuota = vi.fn<(ownerId: string) => void>();
  const remainingLookups = vi.fn<(ownerId: string) => number>().mockReturnValue(17);
  const logger = { info: vi.fn() };
  const service = createMerchantStaffService({
    transaction: (operation) => operation({ staff, redemptions }),
    consumeLookupQuota,
    remainingLookups,
    logger,
    now: () => now,
  });
  return { staff, redemptions, service, consumeLookupQuota, remainingLookups, logger };
}

describe('empleados del comercio', () => {
  it('rnf08 aplica la cuota por dueño antes de consultar la cuenta', async () => {
    const { service, staff, consumeLookupQuota } = setup();
    const error = new Error('Límite alcanzado');
    consumeLookupQuota.mockImplementationOnce(() => {
      throw error;
    });
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBe(error);
    expect(consumeLookupQuota).toHaveBeenCalledExactlyOnceWith('owner');
    expect(staff.lockOwnerAndCandidate).not.toHaveBeenCalled();
  });

  it('rn21 rechaza una cuenta no elegible o ya asociada y no registra un alta', async () => {
    const { service, staff, redemptions, logger } = setup();
    staff.lockOwnerAndCandidate.mockResolvedValueOnce({ candidate: undefined });
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBeInstanceOf(
      StaffAccountUnavailableError,
    );
    expect(staff.addStaff).not.toHaveBeenCalled();
    expect(redemptions.cancelForNewMember).not.toHaveBeenCalled();
    staff.addStaff.mockResolvedValueOnce(undefined);
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBeInstanceOf(
      StaffMembershipConflictError,
    );
    expect(redemptions.cancelForNewMember).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn08 al agregar empleado cancela sus canjes pendientes en ese comercio y audita tras el commit', async () => {
    const { service, redemptions, logger } = setup();
    redemptions.cancelForNewMember.mockResolvedValueOnce([
      { id: 'redemption-1', merchantId: 'merchant', customerId: member.userId },
    ]);

    const added = await service.addStaff('owner', 'merchant', member.email);

    expect(added).toEqual({ ...member, since: now.toISOString() });
    expect(redemptions.cancelForNewMember).toHaveBeenCalledExactlyOnceWith(
      member.userId,
      'merchant',
      now,
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: 'redemption-1',
        merchantId: 'merchant',
        customerId: member.userId,
        reason: 'member_added',
      },
      expect.any(String),
    );
  });

  it('rn08 no audita cancelaciones si la transacción de alta revierte', async () => {
    const { service, redemptions, logger } = setup();
    redemptions.cancelForNewMember.mockRejectedValueOnce(new Error('fallo en transacción'));
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toThrow(
      'fallo en transacción',
    );
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn21 y rnf08 lista con la fecha de alta y las búsquedas que quedan', async () => {
    const { service, remainingLookups, consumeLookupQuota } = setup();
    await expect(service.listStaff('owner', 'merchant')).resolves.toEqual({
      staff: [{ ...member, since: now.toISOString() }],
      lookupsRemaining: 17,
    });
    expect(remainingLookups).toHaveBeenCalledExactlyOnceWith('owner');
    expect(consumeLookupQuota).not.toHaveBeenCalled();
  });

  it('rn21 vuelve a comprobar la propiedad antes de listar o quitar empleados', async () => {
    const { service, staff, logger } = setup();
    staff.lockOwnedMerchant.mockResolvedValue(undefined);
    await expect(service.listStaff('owner', 'merchant')).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    await expect(service.removeStaff('owner', 'merchant', member.userId)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    expect(staff.listStaff).not.toHaveBeenCalled();
    expect(staff.removeStaff).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
