import { randomUUID } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import type { EmbeddingTaskQueue } from '../assistant/assistant-embeddings.ts';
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

function setup(
  canManage = true,
  options: { embeddingTextChanged?: boolean; withEmbedding?: boolean } = {},
) {
  const embeddingSource = {
    id: itemId,
    name: item.name,
    description: item.description,
    tags: item.tags,
  };
  const updateItem = vi.fn<MenuTransactionRepository['updateItem']>().mockResolvedValue({
    item: { ...item, scoreSum: 14, reviewCount: 3 },
    embeddingTextChanged: options.embeddingTextChanged ?? false,
  });
  const createItem = vi.fn<MenuTransactionRepository['createItem']>().mockResolvedValue(item);
  const transaction = {
    lockOwnedMenu: vi.fn<MenuTransactionRepository['lockOwnedMenu']>().mockResolvedValue(canManage),
    archiveMenuItem: vi.fn<MenuTransactionRepository['archiveMenuItem']>().mockResolvedValue(true),
    createItem,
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
  const findMenuItemEmbeddingSource = vi
    .fn<MenuRepository['findMenuItemEmbeddingSource']>()
    .mockResolvedValue(embeddingSource);
  const saveMenuItemEmbeddingIfCurrent = vi
    .fn<MenuRepository['saveMenuItemEmbeddingIfCurrent']>()
    .mockResolvedValue(true);
  const repository = {
    findPublicBySlug,
    findManagedMenu,
    findOwnedMenuItem: vi.fn<MenuRepository['findOwnedMenuItem']>().mockResolvedValue(item),
    findMenuItemEmbeddingSource,
    listMenuItemsMissingEmbeddings: vi
      .fn<MenuRepository['listMenuItemsMissingEmbeddings']>()
      .mockResolvedValue([embeddingSource]),
    saveMenuItemEmbeddingIfCurrent,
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
  const enqueue = vi.fn<EmbeddingTaskQueue['enqueue']>().mockReturnValue(true);
  const embed = vi.fn().mockResolvedValue(Array.from({ length: 384 }, () => 0.1));
  const service = createMenuService({
    repository,
    withTransaction,
    storage,
    consumePhotoQuota: vi.fn(),
    ...(options.withEmbedding && {
      embedding: {
        queue: { enqueue } satisfies EmbeddingTaskQueue,
        embed,
      },
    }),
    now: () => new Date('2026-12-06T12:00:00Z'),
  });
  return {
    service,
    transaction,
    repository,
    findPublicBySlug,
    findManagedMenu,
    updateItem,
    createItem,
    enqueue,
    embed,
    findMenuItemEmbeddingSource,
    saveMenuItemEmbeddingIfCurrent,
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

  it('encola el producto solo después de crear o cambiar su texto y guarda el vector si sigue vigente', async () => {
    const { service, enqueue, embed, findMenuItemEmbeddingSource, saveMenuItemEmbeddingIfCurrent } =
      setup(true, { embeddingTextChanged: true, withEmbedding: true });

    const created = await service.createItem(userId, merchantId, {
      categoryId: item.categoryId,
      name: item.name,
      priceCents: item.priceCents,
      tags: item.tags,
    });
    expect(created.id).toBe(itemId);
    expect(enqueue).toHaveBeenCalledWith('menu_item:' + itemId, expect.any(Function));
    const task = enqueue.mock.calls[0]?.[1];
    expect(task).toBeDefined();
    await task?.();
    expect(findMenuItemEmbeddingSource).toHaveBeenCalledWith(itemId);
    expect(embed).toHaveBeenCalledWith({
      id: itemId,
      name: item.name,
      description: item.description,
      tags: item.tags,
    });
    expect(saveMenuItemEmbeddingIfCurrent).toHaveBeenCalledWith(
      expect.objectContaining({ id: itemId }),
      expect.arrayContaining([0.1]),
    );
  });

  it('enqueueEmbedding usa una clave por plato y avisa si no se pudo encolar (#266)', () => {
    const { service, enqueue } = setup(true, { withEmbedding: true });
    const otherItemId = '99999999-9999-4999-8999-999999999999';

    expect(service.enqueueEmbedding(itemId)).toBe(true);
    expect(service.enqueueEmbedding(otherItemId)).toBe(true);
    enqueue.mockReturnValueOnce(false);
    expect(service.enqueueEmbedding(itemId)).toBe(false);

    expect(enqueue.mock.calls.map(([key]) => key)).toEqual([
      'menu_item:' + itemId,
      'menu_item:' + otherItemId,
      'menu_item:' + itemId,
    ]);
    expect(setup(true).service.enqueueEmbedding(itemId)).toBe(false);
  });

  it('un cambio solo de precio no invalida ni recalcula el embedding', async () => {
    const { service, enqueue } = setup(true, { embeddingTextChanged: false, withEmbedding: true });

    await service.updateItem(userId, merchantId, itemId, { priceCents: 3000 });

    expect(enqueue).not.toHaveBeenCalled();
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
