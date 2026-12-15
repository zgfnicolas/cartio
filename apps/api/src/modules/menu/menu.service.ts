import {
  toScoreSummary,
  type CreateMenuCategoryRequest,
  type CreateMenuItemRequest,
  type ImageContentType,
  type UpdateMenuCategoryRequest,
  type UpdateMenuItemRequest,
} from '@cartio/shared';
import type { EmbeddingTaskQueue } from '../assistant/assistant-embeddings.ts';
import { isImagePath, type ImageStorage } from '../../lib/storage/storage.ts';
import type {
  MenuItemEmbeddingSource,
  MenuRepository,
  MenuTransactionRepository,
} from './menu.repository.ts';

export class MenuNotFoundError extends Error {}
export class MenuConflictError extends Error {}
export class InvalidMenuPhotoPathError extends Error {}

export type MenuUnitOfWork = <T>(
  operation: (transaction: MenuTransactionRepository) => Promise<T>,
) => Promise<T>;

type Dependencies = {
  repository: Pick<
    MenuRepository,
    | 'findPublicBySlug'
    | 'findManagedMenu'
    | 'findOwnedMenuItem'
    | 'findMenuItemEmbeddingSource'
    | 'listMenuItemsMissingEmbeddings'
    | 'saveMenuItemEmbeddingIfCurrent'
  >;
  withTransaction: MenuUnitOfWork;
  storage: ImageStorage;
  consumePhotoQuota: (userId: string) => void;
  embedding?: {
    queue: EmbeddingTaskQueue;
    embed: (source: MenuItemEmbeddingSource) => Promise<number[]>;
    logger?: {
      warn(fields: {
        event: 'assistant.embedding_queue_full';
        entity: 'menu_item';
        id: string;
      }): void;
    };
  };
  now?: () => Date;
};

function toImageUrl(path: string | null, storage: Pick<ImageStorage, 'publicUrl'>) {
  if (path === null) return null;
  try {
    return storage.publicUrl(path);
  } catch {
    return null;
  }
}

type MenuSource = {
  merchantId: string;
  slug?: string;
  categories: Array<{
    id: string;
    name: string;
    sortOrder: number;
    items: Array<{
      id: string;
      categoryId: string;
      name: string;
      description: string | null;
      priceCents: number;
      photoPath: string | null;
      tags: string[];
      available: boolean;
      sortOrder: number;
      scoreSum: number;
      reviewCount: number;
      archivedAt: Date | null;
    }>;
  }>;
};

function toMenu(menu: MenuSource, storage: ImageStorage, includeArchived = false) {
  return {
    merchantId: menu.merchantId,
    ...('slug' in menu && { slug: menu.slug }),
    categories: menu.categories.map((category) => ({
      ...category,
      items: category.items.map(({ photoPath, archivedAt, scoreSum, reviewCount, ...item }) => ({
        ...item,
        photoUrl: toImageUrl(photoPath, storage),
        // RN-14: la Puntuación del producto se muestra desde 3 reseñas; antes figura como "Nuevo".
        ...toScoreSummary(scoreSum, reviewCount),
        ...(includeArchived && { archivedAt }),
      })),
    })),
  };
}

function toMenuItem(
  item: {
    id: string;
    categoryId: string;
    name: string;
    description: string | null;
    priceCents: number;
    photoPath: string | null;
    tags: string[];
    available: boolean;
    sortOrder: number;
    scoreSum: number;
    reviewCount: number;
    archivedAt?: Date | null;
  },
  storage: ImageStorage,
) {
  const { photoPath, archivedAt, scoreSum, reviewCount, ...fields } = item;
  void archivedAt;
  return {
    ...fields,
    photoUrl: toImageUrl(photoPath, storage),
    ...toScoreSummary(scoreSum, reviewCount),
  };
}

export function createMenuService({
  repository,
  withTransaction,
  storage,
  consumePhotoQuota,
  embedding,
  now = () => new Date(),
}: Dependencies) {
  /** Encola el cálculo del embedding de un plato; `false` si no hay cola o está llena. */
  function enqueueEmbedding(itemId: string): boolean {
    if (!embedding) return false;
    const enqueued = embedding.queue.enqueue(`menu_item:${itemId}`, async () => {
      const source = await repository.findMenuItemEmbeddingSource(itemId);
      if (!source) return;
      const vector = await embedding.embed(source);
      await repository.saveMenuItemEmbeddingIfCurrent(source, vector);
    });
    if (!enqueued) {
      embedding.logger?.warn({
        event: 'assistant.embedding_queue_full',
        entity: 'menu_item',
        id: itemId,
      });
    }
    return enqueued;
  }

  async function assertOwned(
    transaction: MenuTransactionRepository,
    userId: string,
    merchantId: string,
  ) {
    if (!(await transaction.lockOwnedMenu(userId, merchantId))) throw new MenuNotFoundError();
  }

  return {
    // También lo usa la reconciliación del arranque (#266): una sola forma de encolar un plato.
    enqueueEmbedding,

    async getPublicMenu(slug: string) {
      const menu = await repository.findPublicBySlug(slug);
      if (!menu) throw new MenuNotFoundError();
      return toMenu(menu, storage);
    },

    async getManagedMenu(userId: string, merchantId: string) {
      const menu = await repository.findManagedMenu(userId, merchantId);
      if (!menu) throw new MenuNotFoundError();
      return toMenu(menu, storage, true);
    },

    async createCategory(userId: string, merchantId: string, input: CreateMenuCategoryRequest) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        const category = await transaction.createCategory(merchantId, input);
        if (!category) throw new MenuConflictError();
        return category;
      });
    },

    async updateCategory(
      userId: string,
      merchantId: string,
      categoryId: string,
      input: UpdateMenuCategoryRequest,
    ) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        if (
          input.name !== undefined &&
          (await transaction.hasCategoryName(merchantId, input.name, categoryId))
        ) {
          throw new MenuConflictError();
        }
        const category = await transaction.updateCategory(merchantId, categoryId, input);
        if (!category) throw new MenuNotFoundError();
        return category;
      });
    },

    async reorderCategories(userId: string, merchantId: string, categoryIds: readonly string[]) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        if (!(await transaction.reorderCategories(merchantId, categoryIds))) {
          throw new MenuNotFoundError();
        }
      });
    },

    async createItem(userId: string, merchantId: string, input: CreateMenuItemRequest) {
      const item = await withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        const item = await transaction.createItem(merchantId, input);
        if (!item) throw new MenuNotFoundError();
        return item;
      });
      enqueueEmbedding(item.id);
      return toMenuItem(item, storage);
    },

    async updateItem(
      userId: string,
      merchantId: string,
      itemId: string,
      input: UpdateMenuItemRequest,
    ) {
      const updated = await withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        const result = await transaction.updateItem(merchantId, itemId, input);
        if (!result) throw new MenuNotFoundError();
        return result;
      });
      if (updated.embeddingTextChanged) enqueueEmbedding(updated.item.id);
      return toMenuItem(updated.item, storage);
    },

    async reorderItems(
      userId: string,
      merchantId: string,
      categoryId: string,
      itemIds: readonly string[],
    ) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        if (!(await transaction.reorderItems(merchantId, categoryId, itemIds))) {
          throw new MenuNotFoundError();
        }
      });
    },

    async setAvailability(userId: string, merchantId: string, itemId: string, available: boolean) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        const item = await transaction.setAvailability(merchantId, itemId, available);
        if (!item) throw new MenuNotFoundError();
        return toMenuItem(item, storage);
      });
    },

    async archiveItem(userId: string, merchantId: string, itemId: string) {
      return withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        if (!(await transaction.archiveMenuItem(merchantId, itemId, now()))) {
          throw new MenuNotFoundError();
        }
      });
    },

    async createItemPhotoUpload(
      userId: string,
      merchantId: string,
      itemId: string,
      contentType: ImageContentType,
    ) {
      if (!(await repository.findOwnedMenuItem(userId, merchantId, itemId))) {
        throw new MenuNotFoundError();
      }
      consumePhotoQuota(userId);
      return storage.createSignedUpload({ folder: 'menu-items', ownerId: itemId, contentType });
    },

    async confirmItemPhoto(userId: string, merchantId: string, itemId: string, path: string) {
      if (!isImagePath(path) || !path.startsWith(`menu-items/${itemId}/`)) {
        throw new InvalidMenuPhotoPathError();
      }
      await storage.verifyUploadedImage(path);
      await withTransaction(async (transaction) => {
        await assertOwned(transaction, userId, merchantId);
        const previous = await transaction.setItemPhoto(merchantId, itemId, path);
        if (previous === undefined) throw new MenuNotFoundError();
      });
      return { photoUrl: toImageUrl(path, storage) };
    },
  };
}

export type MenuService = ReturnType<typeof createMenuService>;
