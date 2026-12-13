import { describe, expect, it, vi } from 'vitest';
import type { RedemptionCancellationService } from '../redemptions/redemptions-cancellation.service.ts';
import type {
  DeactivationRepository,
  DeactivationTransaction,
} from './auth-deactivation.repository.ts';
import { createDeactivationService } from './auth-deactivation.service.ts';

const now = new Date('2026-12-05T12:00:00Z');
const userId = '95c0d83d-b566-47f4-807f-ab91568a86bc';
const photoPath = `avatars/${userId}/4a10aff0-058a-43e0-a7ff-45c0d57a0ac2.jpg`;
const credentials = { passwordHash: 'hash-vigente', photoPath };
const input = { currentPassword: 'contraseña de prueba', reviews: 'keep' } as const;

function setup() {
  const deactivation = {
    lockCustomer: vi.fn<DeactivationTransaction['lockCustomer']>().mockResolvedValue(credentials),
    hasOwnership: vi.fn<DeactivationTransaction['hasOwnership']>().mockResolvedValue(false),
    anonymize: vi.fn<DeactivationTransaction['anonymize']>().mockResolvedValue(undefined),
    clearCustomerData: vi
      .fn<DeactivationTransaction['clearCustomerData']>()
      .mockResolvedValue(undefined),
    findReviewPhotos: vi.fn<DeactivationTransaction['findReviewPhotos']>().mockResolvedValue([]),
    deleteReviews: vi.fn<DeactivationTransaction['deleteReviews']>().mockResolvedValue(undefined),
  };
  const redemptions = {
    cancelForDeactivatedCustomer: vi
      .fn<RedemptionCancellationService['cancelForDeactivatedCustomer']>()
      .mockResolvedValue([]),
  };
  const findCredentials = vi
    .fn<DeactivationRepository['findCredentials']>()
    .mockResolvedValue(credentials);
  const verifyPassword = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const storage = {
    publicUrl: vi.fn<(path: string) => string>(),
    remove: vi.fn<(paths: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
  };
  const logger = { warn: vi.fn(), info: vi.fn() };
  return {
    service: createDeactivationService({
      findCredentials,
      transaction: (operation) => operation({ deactivation, redemptions }),
      verifyPassword,
      storage,
      logger,
      now: () => now,
    }),
    deactivation,
    redemptions,
    verifyPassword,
    storage,
    logger,
  };
}

describe('baja del cliente', () => {
  it('rn23 no cambia datos si la confirmación de contraseña falla', async () => {
    const { service, deactivation, redemptions, verifyPassword } = setup();
    verifyPassword.mockResolvedValueOnce(false);
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'incorrect_password',
    });
    expect(deactivation.lockCustomer).not.toHaveBeenCalled();
    expect(deactivation.anonymize).not.toHaveBeenCalled();
    expect(redemptions.cancelForDeactivatedCustomer).not.toHaveBeenCalled();
  });

  it('rn23 rechaza si la contraseña cambió o la cuenta es dueña al tomar el bloqueo', async () => {
    const { service, deactivation, redemptions, storage } = setup();
    deactivation.lockCustomer.mockResolvedValueOnce({ ...credentials, passwordHash: 'hash-nuevo' });
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'incorrect_password',
    });
    deactivation.hasOwnership.mockResolvedValueOnce(true);
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'merchant_owner',
    });
    expect(deactivation.anonymize).not.toHaveBeenCalled();
    expect(redemptions.cancelForDeactivatedCustomer).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn23 conserva las reseñas si el usuario así lo eligió, cancela sus canjes pendientes y borra solo su avatar', async () => {
    const { service, deactivation, redemptions, storage, logger } = setup();
    redemptions.cancelForDeactivatedCustomer.mockResolvedValueOnce([
      { id: 'redemption-1', merchantId: 'merchant-1', customerId: userId },
    ]);
    await service.deactivate(userId, input);
    expect(deactivation.anonymize).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(redemptions.cancelForDeactivatedCustomer).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(deactivation.clearCustomerData).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(redemptions.cancelForDeactivatedCustomer.mock.invocationCallOrder[0]).toBeLessThan(
      deactivation.clearCustomerData.mock.invocationCallOrder[0]!,
    );
    expect(deactivation.deleteReviews).not.toHaveBeenCalled();
    expect(deactivation.findReviewPhotos).not.toHaveBeenCalled();
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: 'redemption-1',
        merchantId: 'merchant-1',
        customerId: userId,
        reason: 'customer_deactivated',
      },
      expect.any(String),
    );
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([photoPath]);
  });

  it('rn23 no emite auditoría de canjes cancelados si la transacción revierte tras cancelar', async () => {
    const { service, deactivation, redemptions, logger } = setup();
    redemptions.cancelForDeactivatedCustomer.mockResolvedValueOnce([
      { id: 'redemption-1', merchantId: 'merchant-1', customerId: userId },
    ]);
    deactivation.clearCustomerData.mockRejectedValueOnce(new Error('fallo en transacción'));
    await expect(service.deactivate(userId, input)).rejects.toThrow('fallo en transacción');
    expect(logger.info).not.toHaveBeenCalled();
  });
});
