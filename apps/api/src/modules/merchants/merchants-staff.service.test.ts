import { describe, expect, it, vi } from 'vitest';
import type { MerchantStaffTransaction } from './merchants-staff.repository.ts';
import {
  createMerchantStaffService,
  StaffAccountUnavailableError,
  StaffMembershipConflictError,
} from './merchants-staff.service.ts';
import { MerchantProfileNotFoundError } from './merchants.service.ts';

const member = { userId: 'employee-id', name: 'Persona de prueba', email: 'staff@example.test' };

function setup() {
  const tx = {
    lockOwnedMerchant: vi
      .fn<MerchantStaffTransaction['lockOwnedMerchant']>()
      .mockResolvedValue({ logoPath: null, coverPath: null }),
    lockOwnerAndCandidate: vi
      .fn<MerchantStaffTransaction['lockOwnerAndCandidate']>()
      .mockResolvedValue({ candidate: member }),
    addStaff: vi
      .fn<MerchantStaffTransaction['addStaff']>()
      .mockResolvedValue({ userId: member.userId }),
    listStaff: vi.fn<MerchantStaffTransaction['listStaff']>().mockResolvedValue([member]),
    removeStaff: vi
      .fn<MerchantStaffTransaction['removeStaff']>()
      .mockResolvedValue({ userId: member.userId }),
  };
  const consumeLookupQuota = vi.fn<(ownerId: string) => void>();
  const logger = { info: vi.fn() };
  const service = createMerchantStaffService({
    repository: { transaction: (operation) => operation(tx) },
    consumeLookupQuota,
    logger,
  });
  return { tx, service, consumeLookupQuota, logger };
}

describe('empleados del comercio', () => {
  it('rnf08 aplica la cuota por dueño antes de consultar la cuenta', async () => {
    const { service, tx, consumeLookupQuota } = setup();
    const error = new Error('Límite alcanzado');
    consumeLookupQuota.mockImplementationOnce(() => {
      throw error;
    });
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBe(error);
    expect(consumeLookupQuota).toHaveBeenCalledExactlyOnceWith('owner');
    expect(tx.lockOwnerAndCandidate).not.toHaveBeenCalled();
  });

  it('rn21 rechaza una cuenta no elegible o ya asociada y no registra un alta', async () => {
    const { service, tx, logger } = setup();
    tx.lockOwnerAndCandidate.mockResolvedValueOnce({ candidate: undefined });
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBeInstanceOf(
      StaffAccountUnavailableError,
    );
    expect(tx.addStaff).not.toHaveBeenCalled();
    tx.addStaff.mockResolvedValueOnce(undefined);
    await expect(service.addStaff('owner', 'merchant', member.email)).rejects.toBeInstanceOf(
      StaffMembershipConflictError,
    );
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn21 vuelve a comprobar la propiedad antes de listar o quitar empleados', async () => {
    const { service, tx, logger } = setup();
    tx.lockOwnedMerchant.mockResolvedValue(undefined);
    await expect(service.listStaff('owner', 'merchant')).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    await expect(service.removeStaff('owner', 'merchant', member.userId)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    expect(tx.listStaff).not.toHaveBeenCalled();
    expect(tx.removeStaff).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });
});
