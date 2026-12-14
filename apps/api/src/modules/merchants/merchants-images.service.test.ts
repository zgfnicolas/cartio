import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createImageStorage, type ImageStorage } from '../../lib/storage/storage.ts';
import { createMerchantImagesService } from './merchants-images.service.ts';
import type { MerchantImageTransaction } from './merchants.repository.ts';
import { MerchantProfileNotFoundError, toMerchantImages } from './merchants.service.ts';

const merchantId = randomUUID();
const userId = randomUUID();
const path = `merchants/${merchantId}/logo/${randomUUID()}.png`;
const previous = `merchants/${merchantId}/logo/${randomUUID()}.png`;
const storedImages = { logoPath: previous, coverPath: null };

function setup() {
  const transaction = {
    lockOwnedMerchant: vi
      .fn<MerchantImageTransaction['lockOwnedMerchant']>()
      .mockResolvedValue(storedImages),
    setImagePath: vi
      .fn<MerchantImageTransaction['setImagePath']>()
      .mockResolvedValue({ ...storedImages, logoPath: path }),
  };
  const repository = {
    imageTransaction: <T>(operation: (tx: MerchantImageTransaction) => Promise<T>) =>
      operation(transaction),
  };
  const storage = {
    ...createImageStorage(null),
    createSignedUpload: vi.fn<ImageStorage['createSignedUpload']>(),
    verifyUploadedImage: vi
      .fn<ImageStorage['verifyUploadedImage']>()
      .mockResolvedValue({ size: 1024, contentType: 'image/png' }),
    remove: vi.fn<ImageStorage['remove']>().mockResolvedValue(undefined),
  };
  const consumePhotoQuota = vi.fn<(id: string) => void>();
  const service = createMerchantImagesService({
    repository,
    storage,
    consumePhotoQuota,
  });
  return { service, storage, transaction, consumePhotoQuota };
}

describe('imágenes del comercio', () => {
  it('respeta la cuota de la cuenta antes de firmar una subida', () => {
    const { service, storage, consumePhotoQuota } = setup();
    const error = new Error('Cuota agotada');
    consumePhotoQuota.mockImplementation(() => {
      throw error;
    });
    expect(() => service.createUpload(userId, merchantId, 'logo', 'image/png')).toThrow(error);
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
  });

  it('rn22 vuelve a comprobar el permiso después de validar el archivo', async () => {
    const { service, storage, transaction } = setup();
    transaction.lockOwnedMerchant.mockResolvedValueOnce(undefined);
    await expect(service.confirmImage(userId, merchantId, 'logo', path)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    expect(storage.verifyUploadedImage).toHaveBeenCalledExactlyOnceWith(path);
    expect(transaction.setImagePath).not.toHaveBeenCalled();
  });

  it('si falla Storage, no empieza la confirmación en PostgreSQL', async () => {
    const { service, storage, transaction } = setup();
    const error = new Error('Storage no disponible');
    storage.verifyUploadedImage.mockRejectedValueOnce(error);
    await expect(service.confirmImage(userId, merchantId, 'logo', path)).rejects.toBe(error);
    expect(transaction.lockOwnedMerchant).not.toHaveBeenCalled();
    expect(transaction.setImagePath).not.toHaveBeenCalled();
  });

  it('si falla la escritura, conserva los objetos para el procedimiento de limpieza', async () => {
    const { service, storage, transaction } = setup();
    const error = new Error('Escritura fallida');
    transaction.setImagePath.mockRejectedValueOnce(error);
    await expect(service.confirmImage(userId, merchantId, 'logo', path)).rejects.toBe(error);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('reintentar una confirmación vigente no vuelve a escribir el comercio', async () => {
    const { service, transaction } = setup();
    transaction.lockOwnedMerchant.mockResolvedValueOnce({ logoPath: path, coverPath: null });
    await service.confirmImage(userId, merchantId, 'logo', path);
    expect(transaction.setImagePath).not.toHaveBeenCalled();
  });

  it('devuelve URLs nulas si Storage falta y el comercio conserva las rutas', () => {
    expect(toMerchantImages(storedImages, createImageStorage(null))).toEqual({
      logoUrl: null,
      coverUrl: null,
    });
  });
});
