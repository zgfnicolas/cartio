import { describe, expect, it, vi } from 'vitest';
import { removeDeactivationPhotos } from './auth-deactivation-cleanup.ts';
import type { DeactivationPhoto } from './auth-deactivation.repository.ts';

const ownerId = '95c0d83d-b566-47f4-807f-ab91568a86bc';
const path = `reviews/${ownerId}/4a10aff0-058a-43e0-a7ff-45c0d57a0ac2.jpg`;
const publicBase = 'https://storage.example.test/storage/v1/object/public/images';
const review = {
  ownerId,
  folder: 'reviews',
  reference: `${publicBase}/${path}`,
} as const;

function setup(photos: DeactivationPhoto[] = [review]) {
  const storage = {
    publicUrl: (objectPath: string) => `${publicBase}/${objectPath}`,
    remove: vi.fn<(paths: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
  };
  const logger = { warn: vi.fn() };
  return {
    remove: () => removeDeactivationPhotos(photos, { storage, logger }),
    storage,
    logger,
  };
}

describe('limpieza de fotos al dar de baja la cuenta', () => {
  it('rn17 borra el objeto a partir de una ruta propia o una URL del bucket', async () => {
    for (const reference of [path, review.reference]) {
      const context = setup([{ ...review, reference }]);
      await context.remove();
      expect(context.storage.remove).toHaveBeenCalledExactlyOnceWith([path]);
      expect(context.logger.warn).not.toHaveBeenCalled();
    }
  });

  it('rn23 registra la ruta pendiente y sigue con la próxima foto si Storage falla', async () => {
    const secondPath = `reviews/${ownerId}/8aaecfa2-0cbb-4fa0-b333-704712fdaafe.webp`;
    const { remove, storage, logger } = setup([review, { ...review, reference: secondPath }]);
    storage.remove.mockRejectedValueOnce(new Error('Storage temporalmente no disponible'));
    await remove();
    expect(storage.remove.mock.calls).toEqual([[[path]], [[secondPath]]]);
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      {
        event: 'account.deactivation_photo_cleanup_failed',
        folder: 'reviews',
        ownerId,
        path,
        errorName: 'Error',
      },
      'Quedó pendiente borrar una foto de una cuenta dada de baja',
    );
  });

  it('rn17 omite referencias de un bucket ajeno o de otra reseña', async () => {
    const cases = [
      {
        ...review,
        reference: `https://otro.example.test/storage/v1/object/public/images/${path}?token=privado`,
      },
      { ...review, ownerId: '5bd7caa1-586b-4fdb-8393-144b08aff214' },
    ];
    for (const job of cases) {
      const { remove, storage, logger } = setup([job]);
      await remove();
      expect(storage.remove).not.toHaveBeenCalled();
      expect(logger.warn).toHaveBeenCalledOnce();
      expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('token=privado');
    }
  });
});
