import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createImageStorage, type ImageStorage } from '../../lib/storage/storage.ts';
import type { MenuRepository, MenuTransactionRepository } from './menu.repository.ts';
import { createMenuService, MenuNotFoundError, type MenuUnitOfWork } from './menu.service.ts';

const merchantId = randomUUID();
const itemId = randomUUID();
const userId = randomUUID();
const item = {
  id: itemId,
  categoryId: randomUUID(),
  name: 'Café',
  description: null,
  priceCents: 2500,
  photoPath: null,
  tags: [],
  available: false,
  sortOrder: 0,
  scoreSum: 0,
  reviewCount: 0,
  archivedAt: null,
};

function setup(canManage = true) {
  const updateItem = vi
    .fn<MenuTransactionRepository['updateItem']>()
    .mockResolvedValue({ ...item, scoreSum: 14, reviewCount: 3 });
  const transaction = {
    lockOwnedMenu: vi.fn<MenuTransactionRepository['lockOwnedMenu']>().mockResolvedValue(canManage),
    archiveMenuItem: vi.fn<MenuTransactionRepository['archiveMenuItem']>().mockResolvedValue(true),
    updateItem,
  } as unknown as MenuTransactionRepository;
  const findPublicBySlug = vi.fn<MenuRepository['findPublicBySlug']>().mockResolvedValue({
    merchantId,
    slug: 'cafe-del-barrio',
    categories: [{ id: randomUUID(), name: 'Cafés', sortOrder: 0, items: [item] }],
  });
  const findManagedMenu = vi.fn<MenuRepository['findManagedMenu']>().mockResolvedValue({
    merchantId,
    categories: [
      {
        id: randomUUID(),
        name: 'Cafés',
        sortOrder: 0,
        items: [{ ...item, scoreSum: 14, reviewCount: 3 }],
      },
    ],
  });
  const repository = {
    findPublicBySlug,
    findManagedMenu,
    findOwnedMenuItem: vi.fn<MenuRepository['findOwnedMenuItem']>().mockResolvedValue(item),
  } as unknown as MenuRepository;
  const withTransaction: MenuUnitOfWork = async <T>(
    operation: (tx: MenuTransactionRepository) => Promise<T>,
  ) => operation(transaction);
  const storage = {
    ...createImageStorage(null),
    publicUrl: vi.fn((path: string) => `https://images.example.test/${path}`),
    createSignedUpload: vi.fn<ImageStorage['createSignedUpload']>(),
    verifyUploadedImage: vi.fn<ImageStorage['verifyUploadedImage']>(),
  };
  const service = createMenuService({
    repository,
    withTransaction,
    storage,
    consumePhotoQuota: vi.fn(),
    now: () => new Date('2026-12-06T12:00:00Z'),
  });
  return {
    service,
    transaction,
    repository,
    findPublicBySlug,
    findManagedMenu,
    updateItem,
    withTransaction,
    storage,
  };
}

describe('menú del comercio', () => {
  it('rn14 expone productos agotados, construye la URL de la foto y calcula la Puntuación', async () => {
    const { service, findPublicBySlug } = setup();
    const menu = await service.getPublicMenu('cafe-del-barrio');
    expect(menu.categories[0]?.items[0]).toMatchObject({
      available: false,
      photoUrl: null,
      averageScore: null,
      reviewCount: 0,
      isNew: true,
    });

    findPublicBySlug.mockResolvedValueOnce({
      merchantId,
      slug: 'cafe-del-barrio',
      categories: [
        {
          id: randomUUID(),
          name: 'Cafés',
          sortOrder: 0,
          items: [{ ...item, scoreSum: 13, reviewCount: 3 }],
        },
      ],
    });
    const scoredMenu = await service.getPublicMenu('cafe-del-barrio');
    expect(scoredMenu.categories[0]?.items[0]).toMatchObject({
      averageScore: 4.3,
      reviewCount: 3,
      isNew: false,
    });
  });

  it('rn14 expone la Puntuación también en el menú de gestión y al actualizar un producto', async () => {
    const { service } = setup();
    const managed = await service.getManagedMenu(userId, merchantId);
    expect(managed.categories[0]?.items[0]).toMatchObject({
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
      archivedAt: null,
    });

    const updated = await service.updateItem(userId, merchantId, itemId, { name: 'Café doble' });
    expect(updated).toMatchObject({
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
    });
  });

  it('rn26 archiva el producto y delega la desactivación de recompensas en la transacción', async () => {
    const { service, transaction } = setup();
    await service.archiveItem(userId, merchantId, itemId);
    expect(transaction.archiveMenuItem).toHaveBeenCalledExactlyOnceWith(
      merchantId,
      itemId,
      new Date('2026-12-06T12:00:00Z'),
    );
  });

  it('rn26 no archiva si el dueño perdió el permiso antes de escribir', async () => {
    const { service, transaction } = setup(false);
    await expect(service.archiveItem(userId, merchantId, itemId)).rejects.toBeInstanceOf(
      MenuNotFoundError,
    );
    expect(transaction.archiveMenuItem).not.toHaveBeenCalled();
  });
});
