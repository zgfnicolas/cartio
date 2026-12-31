import { describe, expect, it, vi } from 'vitest';
import { ApiError, RateLimitError } from '../../middlewares/problem.ts';
import type { ProfileRecord, ProfileRepository } from './auth-profile.repository.ts';
import { createProfileService, ProfileError } from './auth-profile.service.ts';

const now = new Date('2026-12-05T14:00:00.000Z');
const userId = '5acf62c6-bad3-4b52-88d1-50214def5e54';
const otherUserId = '0f3c2a1e-0000-4000-8000-000000000001';
const photo = (owner: string, file = '11111111-1111-4111-8111-111111111111') =>
  `avatars/${owner}/${file}.webp`;
const newPhoto = photo(userId);
const oldPhoto = photo(userId, '22222222-2222-4222-8222-222222222222');

const record = (overrides: Partial<ProfileRecord> = {}): ProfileRecord => ({
  id: userId,
  name: 'Ana',
  email: 'ana@example.test',
  role: 'customer',
  emailVerifiedAt: null,
  photoPath: null,
  ...overrides,
});

// `null` simula una cuenta que ya no está activa.
function setup(active: ProfileRecord | null = record({ photoPath: oldPhoto })) {
  const current = active ?? undefined;
  type Transaction = Parameters<Parameters<ProfileRepository['transaction']>[0]>[0];
  const transaction = {
    lockActiveUser: vi.fn<Transaction['lockActiveUser']>().mockResolvedValue(current),
    setPhotoPath: vi
      .fn<Transaction['setPhotoPath']>()
      .mockImplementation((_id, photoPath) => Promise.resolve(record({ photoPath }))),
  };
  const updateName = vi
    .fn<ProfileRepository['updateName']>()
    .mockImplementation((_id, name) => Promise.resolve(current && { ...current, name }));
  const repository: ProfileRepository = {
    transaction: (run) => run(transaction),
    findProfile: vi.fn<ProfileRepository['findProfile']>().mockResolvedValue(current),
    updateName,
  };
  const storage = {
    createSignedUpload: vi.fn().mockResolvedValue({
      path: newPhoto,
      uploadUrl: 'https://storage.example.test/upload',
      token: 'tok',
    }),
    verifyUploadedImage: vi.fn().mockResolvedValue({ size: 1000, contentType: 'image/webp' }),
    remove: vi.fn().mockResolvedValue(undefined),
    publicUrl: vi.fn((path: string) => `https://storage.example.test/public/${path}`),
  };
  const consumePhotoQuota = vi.fn();
  const logger = { warn: vi.fn() };
  const service = createProfileService({
    repository,
    storage,
    consumePhotoQuota,
    logger,
    now: () => now,
  });
  return { service, updateName, transaction, storage, consumePhotoQuota, logger };
}

const isProfileError = (code: string) => (error: unknown) =>
  error instanceof ProfileError && error.code === code;

describe('servicio de perfil', () => {
  it('devuelve el perfil con la URL pública de la foto guardada', async () => {
    const { service } = setup(record({ photoPath: oldPhoto, emailVerifiedAt: now }));
    await expect(service.getProfile(userId)).resolves.toEqual({
      id: userId,
      name: 'Ana',
      email: 'ana@example.test',
      role: 'customer',
      emailVerified: true,
      sharedAccount: false,
      photoUrl: `https://storage.example.test/public/${oldPhoto}`,
    });
  });

  it('devuelve photoUrl null si no hay foto', async () => {
    const { service, storage } = setup(record());
    await expect(service.getProfile(userId)).resolves.toMatchObject({ photoUrl: null });
    expect(storage.publicUrl).not.toHaveBeenCalled();
  });

  it('rn23 un usuario que ya no está activo no tiene perfil', async () => {
    const { service } = setup(null);
    await expect(service.getProfile(userId)).rejects.toSatisfy(isProfileError('profile_not_found'));
    await expect(service.updateName(userId, 'Ana')).rejects.toSatisfy(
      isProfileError('profile_not_found'),
    );
    await expect(service.removePhoto(userId)).rejects.toSatisfy(
      isProfileError('profile_not_found'),
    );
  });

  it('rn23 una cuenta dada de baja no borra nada de Storage al quitar la foto', async () => {
    const { service, storage, transaction } = setup(null);
    await expect(service.removePhoto(userId)).rejects.toSatisfy(
      isProfileError('profile_not_found'),
    );
    expect(transaction.setPhotoPath).not.toHaveBeenCalled();
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('cambia el nombre con la fecha del reloj inyectado', async () => {
    const { service, updateName } = setup(record());
    await expect(service.updateName(userId, 'Ana María')).resolves.toMatchObject({
      name: 'Ana María',
    });
    expect(updateName).toHaveBeenCalledExactlyOnceWith(userId, 'Ana María', now);
  });

  it('rn17 firma la subida en avatars con el id de la sesión, después de cobrar el cupo', async () => {
    const { service, storage, consumePhotoQuota } = setup();
    await expect(service.createPhotoUpload(userId, 'image/webp')).resolves.toMatchObject({
      path: newPhoto,
    });
    expect(consumePhotoQuota).toHaveBeenCalledExactlyOnceWith(userId);
    expect(storage.createSignedUpload).toHaveBeenCalledExactlyOnceWith({
      folder: 'avatars',
      ownerId: userId,
      contentType: 'image/webp',
    });
  });

  it('rnf08 sin cupo no firma la subida', async () => {
    const { service, storage, consumePhotoQuota } = setup();
    consumePhotoQuota.mockImplementation(() => {
      throw new RateLimitError(60);
    });
    await expect(service.createPhotoUpload(userId, 'image/png')).rejects.toBeInstanceOf(
      RateLimitError,
    );
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
  });

  it('rn17 rechaza rutas de otro usuario, de otra carpeta o armadas a mano sin tocar Storage ni la base', async () => {
    const { service, storage, transaction } = setup();
    const foreign = [
      photo(otherUserId),
      `reviews/${userId}/11111111-1111-4111-8111-111111111111.webp`,
      `merchants/${userId}/11111111-1111-4111-8111-111111111111.png`,
      `avatars/${userId}/../${otherUserId}/11111111-1111-4111-8111-111111111111.webp`,
      `avatars/${userId}/foto.gif`,
      'https://otro.example.test/foto.webp',
    ];
    for (const path of foreign) {
      await expect(service.confirmPhoto(userId, path), path).rejects.toSatisfy(
        isProfileError('invalid_photo_path'),
      );
    }
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();
    expect(transaction.lockActiveUser).not.toHaveBeenCalled();
  });

  it('rn17 una imagen inválida no cambia la base', async () => {
    const { service, storage, transaction } = setup();
    storage.verifyUploadedImage.mockRejectedValueOnce(
      new ApiError(400, 'invalid_image', 'La imagen no sirve'),
    );
    await expect(service.confirmPhoto(userId, newPhoto)).rejects.toMatchObject({
      code: 'invalid_image',
    });
    expect(transaction.setPhotoPath).not.toHaveBeenCalled();
  });

  it('rn17 guarda la ruta firmada y borra la foto anterior después de guardar', async () => {
    const { service, storage, transaction } = setup();
    await expect(service.confirmPhoto(userId, newPhoto)).resolves.toMatchObject({
      photoUrl: `https://storage.example.test/public/${newPhoto}`,
    });
    expect(transaction.setPhotoPath).toHaveBeenCalledExactlyOnceWith(userId, newPhoto, now);
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([oldPhoto]);
    expect(transaction.setPhotoPath.mock.invocationCallOrder[0]).toBeLessThan(
      storage.remove.mock.invocationCallOrder[0] ?? 0,
    );
  });

  it('confirmar la misma foto dos veces no la borra', async () => {
    const { service, storage } = setup(record({ photoPath: newPhoto }));
    await service.confirmPhoto(userId, newPhoto);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('si no se puede borrar la foto anterior, el cambio se guarda igual y se loguea sin la ruta', async () => {
    const { service, storage, logger } = setup();
    storage.remove.mockRejectedValueOnce(new ApiError(503, 'storage_unavailable', 'Sin Storage'));
    await expect(service.confirmPhoto(userId, newPhoto)).resolves.toMatchObject({
      photoUrl: expect.stringContaining(newPhoto) as unknown,
    });
    expect(logger.warn).toHaveBeenCalledExactlyOnceWith(
      { event: 'profile.photo_cleanup_failed', userId, errorName: 'ApiError' },
      expect.any(String),
    );
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain(oldPhoto);
  });

  it('si la transacción falla por una causa inesperada, también borra lo subido', async () => {
    const { service, storage, transaction } = setup();
    transaction.lockActiveUser.mockRejectedValueOnce(new Error('base caída'));
    await expect(service.confirmPhoto(userId, newPhoto)).rejects.toThrow('base caída');
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([newPhoto]);
  });

  it('sin Storage configurado, el perfil responde con photoUrl null', async () => {
    const { service, storage } = setup(record({ photoPath: oldPhoto }));
    storage.publicUrl.mockImplementation(() => {
      throw new ApiError(503, 'storage_not_configured', 'Sin Storage');
    });
    await expect(service.getProfile(userId)).resolves.toMatchObject({ photoUrl: null });
  });

  it('rn23 si la cuenta se dio de baja antes de guardar, borra lo subido y no queda huérfano', async () => {
    const { service, storage, transaction } = setup(null);
    await expect(service.confirmPhoto(userId, newPhoto)).rejects.toSatisfy(
      isProfileError('profile_not_found'),
    );
    expect(transaction.setPhotoPath).not.toHaveBeenCalled();
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([newPhoto]);
  });

  it('quita la foto y borra el archivo', async () => {
    const { service, storage, transaction } = setup();
    await service.removePhoto(userId);
    expect(transaction.setPhotoPath).toHaveBeenCalledExactlyOnceWith(userId, null, now);
    expect(storage.remove).toHaveBeenCalledExactlyOnceWith([oldPhoto]);
  });

  it('quitar la foto sin tener una no llama a Storage', async () => {
    const { service, storage } = setup(record());
    await service.removePhoto(userId);
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
