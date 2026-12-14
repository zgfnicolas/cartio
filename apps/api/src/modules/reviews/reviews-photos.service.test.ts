import { describe, expect, it, vi } from 'vitest';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type {
  ReviewPhotoRecord,
  ReviewPhotoTransaction,
  ReviewPhotosRepository,
} from './reviews-photos.repository.ts';
import { ReviewPhotoError, createReviewPhotosService } from './reviews-photos.service.ts';

const now = new Date('2026-12-07T15:00:00.000Z');
const userId = '0b8f9d1e-2c3a-4b5d-8e6f-7a8b9c0d1e2f';
const reviewId = '6f1d9c8e-1b2a-4c3d-9e8f-0a1b2c3d4e5f';
const photoPath = (n: number) => `reviews/${reviewId}/0000000${n}-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`;

type ReviewState = {
  id: string;
  status: 'published' | 'hidden';
  deletedAt: Date | null;
  createdAt: Date;
};

function setup(options: { review?: ReviewState | null; photos?: ReviewPhotoRecord[] } = {}) {
  const review =
    options.review === null
      ? undefined
      : (options.review ?? {
          id: reviewId,
          status: 'published' as const,
          deletedAt: null,
          createdAt: now,
        });
  const photos = [...(options.photos ?? [])];
  const tx = {
    lockAuthorReview: vi.fn<ReviewPhotoTransaction['lockAuthorReview']>().mockResolvedValue(review),
    listPhotos: vi.fn<ReviewPhotoTransaction['listPhotos']>(() => Promise.resolve([...photos])),
    insertPhoto: vi.fn<ReviewPhotoTransaction['insertPhoto']>((_reviewId, path, sortOrder) =>
      Promise.resolve({ id: `foto-${sortOrder}`, path, sortOrder }),
    ),
    deletePhoto: vi.fn<ReviewPhotoTransaction['deletePhoto']>((_reviewId, photoId) =>
      Promise.resolve(photos.find((photo) => photo.id === photoId)?.path),
    ),
  };
  const repository = {
    findAuthorReview: vi
      .fn<ReviewPhotosRepository['findAuthorReview']>()
      .mockResolvedValue(review && { ...review, photoCount: photos.length }),
    transaction: vi.fn(<T>(operation: (transaction: ReviewPhotoTransaction) => Promise<T>) =>
      operation(tx),
    ) as unknown as ReviewPhotosRepository['transaction'],
  };
  const storage = {
    createSignedUpload: vi.fn<ImageStorage['createSignedUpload']>().mockResolvedValue({
      path: photoPath(9),
      uploadUrl: 'https://storage.example.test/upload',
      token: 'token',
    }),
    verifyUploadedImage: vi
      .fn<ImageStorage['verifyUploadedImage']>()
      .mockResolvedValue({ size: 1024, contentType: 'image/jpeg' }),
    remove: vi.fn<ImageStorage['remove']>().mockResolvedValue(undefined),
    publicUrl: (path: string) => `https://storage.example.test/${path}`,
  };
  const consumePhotoQuota = vi.fn<(userId: string) => void>();
  const logger = { warn: vi.fn() };
  const service = createReviewPhotosService({
    repository,
    storage,
    consumePhotoQuota,
    logger,
    now: () => now,
  });
  return { service, repository, tx, storage, consumePhotoQuota, logger };
}

const expectCode = (promise: Promise<unknown>, code: string) =>
  expect(promise).rejects.toMatchObject({ constructor: ReviewPhotoError, code });

describe('fotos de reseñas', () => {
  it('rn17 firma la subida en la carpeta de la reseña y gasta el cupo', async () => {
    const { service, storage, consumePhotoQuota } = setup();
    await expect(service.createUpload(userId, reviewId, 'image/jpeg')).resolves.toMatchObject({
      path: photoPath(9),
    });
    expect(consumePhotoQuota).toHaveBeenCalledWith(userId);
    expect(storage.createSignedUpload).toHaveBeenCalledWith({
      folder: 'reviews',
      ownerId: reviewId,
      contentType: 'image/jpeg',
    });
  });

  it('rn17 una reseña ajena o inexistente no se encuentra y no gasta cupo', async () => {
    const { service, consumePhotoQuota, storage } = setup({ review: null });
    await expectCode(service.createUpload(userId, reviewId, 'image/jpeg'), 'review_not_found');
    expect(consumePhotoQuota).not.toHaveBeenCalled();
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
  });

  it('rn13 fuera de las 48 h, oculta o borrada no se puede editar', async () => {
    const late = new Date(now.getTime() - 48 * 60 * 60 * 1000 - 1);
    for (const review of [
      { id: reviewId, status: 'published' as const, deletedAt: null, createdAt: late },
      { id: reviewId, status: 'hidden' as const, deletedAt: null, createdAt: now },
      { id: reviewId, status: 'published' as const, deletedAt: now, createdAt: now },
    ]) {
      const { service, consumePhotoQuota } = setup({ review });
      await expectCode(service.createUpload(userId, reviewId, 'image/png'), 'review_not_editable');
      await expectCode(service.confirm(userId, reviewId, photoPath(1)), 'review_not_editable');
      expect(consumePhotoQuota).not.toHaveBeenCalled();
    }
  });

  it('rn17 con 3 fotos rechaza pedir otra subida sin gastar cupo', async () => {
    const photos = [0, 1, 2].map((n) => ({ id: `foto-${n}`, path: photoPath(n), sortOrder: n }));
    const { service, consumePhotoQuota } = setup({ photos });
    await expectCode(service.createUpload(userId, reviewId, 'image/jpeg'), 'review_photo_limit');
    expect(consumePhotoQuota).not.toHaveBeenCalled();
  });

  it('rn17 confirma la foto en el primer lugar libre y devuelve su URL pública', async () => {
    const { service, tx, storage } = setup({
      photos: [
        { id: 'foto-0', path: photoPath(0), sortOrder: 0 },
        { id: 'foto-2', path: photoPath(2), sortOrder: 2 },
      ],
    });
    await expect(service.confirm(userId, reviewId, photoPath(5))).resolves.toEqual({
      photo: { id: 'foto-1', url: `https://storage.example.test/${photoPath(5)}`, sortOrder: 1 },
      created: true,
    });
    expect(storage.verifyUploadedImage).toHaveBeenCalledWith(photoPath(5));
    expect(tx.insertPhoto).toHaveBeenCalledWith(reviewId, photoPath(5), 1, now);
  });

  it('rn17 rechaza rutas de otra reseña o armadas a mano sin tocar Storage', async () => {
    const { service, storage, repository } = setup();
    for (const path of [
      'reviews/0b8f9d1e-2c3a-4b5d-8e6f-7a8b9c0d1e2f/00000001-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg',
      `avatars/${userId}/00000001-1b2a-4c3d-9e8f-0a1b2c3d4e5f.jpg`,
      `reviews/${reviewId}/foto.jpg`,
    ])
      await expectCode(service.confirm(userId, reviewId, path), 'invalid_photo_path');
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();
    expect(repository.findAuthorReview).not.toHaveBeenCalled();
  });

  it('rn17 en una reseña ajena no valida ni borra el archivo', async () => {
    const { service, storage } = setup({ review: null });
    await expectCode(service.confirm(userId, reviewId, photoPath(1)), 'review_not_found');
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn17 un archivo inválido corta antes de la base (Storage lo borra al validar)', async () => {
    const { service, storage, repository } = setup();
    storage.verifyUploadedImage.mockRejectedValue(new Error('invalid_image'));
    await expect(service.confirm(userId, reviewId, photoPath(1))).rejects.toThrow('invalid_image');
    expect(repository.transaction).not.toHaveBeenCalled();
  });

  it('confirmar dos veces la misma ruta devuelve la foto guardada sin duplicarla', async () => {
    const { service, tx, storage } = setup({
      photos: [{ id: 'foto-0', path: photoPath(1), sortOrder: 0 }],
    });
    await expect(service.confirm(userId, reviewId, photoPath(1))).resolves.toMatchObject({
      photo: { id: 'foto-0', sortOrder: 0 },
      created: false,
    });
    expect(tx.insertPhoto).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn17 si el límite se alcanzó mientras subía, borra lo subido', async () => {
    const { service, tx, storage } = setup();
    tx.listPhotos.mockResolvedValue(
      [0, 1, 2].map((n) => ({ id: `foto-${n}`, path: photoPath(n), sortOrder: n })),
    );
    await expectCode(service.confirm(userId, reviewId, photoPath(5)), 'review_photo_limit');
    expect(storage.remove).toHaveBeenCalledWith([photoPath(5)]);
  });

  it('rn17 si falla la escritura, borra lo subido y registra si Storage también falla', async () => {
    const { service, tx, storage, logger } = setup();
    tx.insertPhoto.mockRejectedValue(new Error('se cayó la base'));
    storage.remove.mockRejectedValue(new Error('storage caído'));
    await expect(service.confirm(userId, reviewId, photoPath(5))).rejects.toThrow(
      'se cayó la base',
    );
    expect(storage.remove).toHaveBeenCalledWith([photoPath(5)]);
    expect(logger.warn).toHaveBeenCalledWith(
      { event: 'review.photo_cleanup_failed', reviewId, errorName: 'Error' },
      expect.any(String),
    );
  });

  it('rn17 quitar una foto la borra después del commit y tolera que falle Storage', async () => {
    const { service, storage, logger } = setup({
      photos: [{ id: 'foto-0', path: photoPath(0), sortOrder: 0 }],
    });
    storage.remove.mockRejectedValue(new Error('storage caído'));
    await expect(service.remove(userId, reviewId, 'foto-0')).resolves.toBeUndefined();
    expect(storage.remove).toHaveBeenCalledWith([photoPath(0)]);
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it('quitar una foto que no es de la reseña no se encuentra', async () => {
    const { service, storage } = setup();
    await expectCode(service.remove(userId, reviewId, 'foto-ajena'), 'photo_not_found');
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
