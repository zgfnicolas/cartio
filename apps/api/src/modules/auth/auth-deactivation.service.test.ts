import { describe, expect, it, vi } from 'vitest';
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
  const tx = {
    lockCustomer: vi.fn<DeactivationTransaction['lockCustomer']>().mockResolvedValue(credentials),
    hasOwnership: vi.fn<DeactivationTransaction['hasOwnership']>().mockResolvedValue(false),
    anonymize: vi.fn<DeactivationTransaction['anonymize']>().mockResolvedValue(undefined),
    clearCustomerData: vi
      .fn<DeactivationTransaction['clearCustomerData']>()
      .mockResolvedValue(undefined),
    findReviewPhotos: vi.fn<DeactivationTransaction['findReviewPhotos']>().mockResolvedValue([]),
    deleteReviews: vi.fn<DeactivationTransaction['deleteReviews']>().mockResolvedValue(undefined),
  };
  const repository: DeactivationRepository = {
    findCredentials: vi
      .fn<DeactivationRepository['findCredentials']>()
      .mockResolvedValue(credentials),
    transaction: (operation) => operation(tx),
  };
  const verifyPassword = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const storage = {
    publicUrl: vi.fn<(path: string) => string>(),
    remove: vi.fn<(paths: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
  };
  const logger = { warn: vi.fn() };
  return {
    service: createDeactivationService({
      repository,
      verifyPassword,
      storage,
      logger,
      now: () => now,
    }),
    tx,
    verifyPassword,
    storage,
  };
}

describe('baja del cliente', () => {
  it('rn23 no cambia datos si la confirmación de contraseña falla', async () => {
    const { service, tx, verifyPassword } = setup();
    verifyPassword.mockResolvedValueOnce(false);
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'incorrect_password',
    });
    expect(tx.lockCustomer).not.toHaveBeenCalled();
    expect(tx.anonymize).not.toHaveBeenCalled();
  });

  it('rn23 rechaza si la contraseña cambió o la cuenta es dueña al tomar el bloqueo', async () => {
    const { service, tx, storage } = setup();
    tx.lockCustomer.mockResolvedValueOnce({ ...credentials, passwordHash: 'hash-nuevo' });
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'incorrect_password',
    });
    tx.hasOwnership.mockResolvedValueOnce(true);
    await expect(service.deactivate(userId, input)).rejects.toMatchObject({
      code: 'merchant_owner',
    });
    expect(tx.anonymize).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn23 conserva las reseñas si el usuario así lo eligió y borra solo su avatar', async () => {
    const { service, tx, storage } = setup();
    await service.deactivate(userId, input);
    expect(tx.anonymize).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(tx.clearCustomerData).toHaveBeenCalledExactlyOnceWith(userId, now);
    expect(tx.deleteReviews).not.toHaveBeenCalled();
    expect(tx.findReviewPhotos).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([photoPath]);
  });
});
