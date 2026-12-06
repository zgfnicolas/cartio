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
    lockMerchantImages: vi
      .fn<MerchantImageTransaction['lockMerchantImages']>()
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
    logger: { warn: vi.fn() },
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

  it('rn22 vuelve a comprobar el permiso antes de validar el archivo', async () => {
    const { service, storage, transaction } = setup();
    transaction.lockOwnedMerchant.mockResolvedValueOnce(undefined);
    await expect(service.confirmImage(userId, merchantId, 'logo', path)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();
    expect(transaction.setImagePath).not.toHaveBeenCalled();
  });

  it('limpia la nueva subida si falla la escritura y conserva la anterior', async () => {
    const { service, storage, transaction } = setup();
    const error = new Error('Escritura fallida');
    transaction.setImagePath.mockRejectedValueOnce(error);
    await expect(service.confirmImage(userId, merchantId, 'logo', path)).rejects.toBe(error);
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([path]);
  });

  it('conserva un objeto si la otra imagen todavía lo referencia', async () => {
    const { service, storage, transaction } = setup();
    transaction.lockMerchantImages.mockResolvedValueOnce({ logoPath: path, coverPath: previous });
    await service.confirmImage(userId, merchantId, 'logo', path);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('devuelve URLs nulas si Storage falta y el comercio conserva las rutas', () => {
    expect(toMerchantImages(storedImages, createImageStorage(null))).toEqual({
      logoUrl: null,
      coverUrl: null,
    });
  });
});
