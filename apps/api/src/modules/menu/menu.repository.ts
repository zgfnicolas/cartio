import { and, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuCategories,
  menuItems,
  merchantMembers,
  merchants,
  rewards,
  users,
} from '../../db/schema/index.ts';

type MenuDb = Pick<Db, 'select' | 'insert' | 'update'>;
type ItemRow = {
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
};
export type MenuItemEmbeddingSource = Pick<ItemRow, 'id' | 'name' | 'description' | 'tags'>;
export type UpdatedMenuItem = {
  item: ItemRow;
  embeddingTextChanged: boolean;
};

const itemColumns = {
  id: menuItems.id,
  categoryId: menuItems.categoryId,
  name: menuItems.name,
  description: menuItems.description,
  priceCents: menuItems.priceCents,
  photoPath: menuItems.photoUrl,
  tags: menuItems.tags,
  available: menuItems.available,
  sortOrder: menuItems.sortOrder,
  scoreSum: menuItems.scoreSum,
  reviewCount: menuItems.reviewCount,
  archivedAt: menuItems.archivedAt,
};

async function readMenu(db: MenuDb, merchantId: string, slug?: string, includeArchived = false) {
  const categories = await db
    .select({
      id: menuCategories.id,
      name: menuCategories.name,
      sortOrder: menuCategories.sortOrder,
    })
    .from(menuCategories)
    .where(eq(menuCategories.merchantId, merchantId))
    .orderBy(menuCategories.sortOrder, menuCategories.id);
  const items = categories.length
    ? await db
        .select(itemColumns)
        .from(menuItems)
        .where(
          and(
            eq(menuItems.merchantId, merchantId),
            inArray(
              menuItems.categoryId,
              categories.map(({ id }) => id),
            ),
            ...(includeArchived ? [] : [isNull(menuItems.archivedAt)]),
          ),
        )
        .orderBy(menuItems.categoryId, menuItems.sortOrder, menuItems.id)
    : [];
  return {
    merchantId,
    ...(slug !== undefined && { slug }),
    categories: categories.map((category) => ({
      ...category,
      items: items.filter((item) => item.categoryId === category.id),
    })),
  };
}

async function lockOwnedMenu(db: MenuDb, userId: string, merchantId: string) {
  const [user] = await db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, userId),
        eq(users.role, 'customer'),
        isNull(users.deactivatedAt),
        sql`${users.emailVerifiedAt} IS NOT NULL`,
      ),
    )
    .for('update');
  if (!user) return false;

  const [merchant] = await db
    .select({ id: merchants.id })
    .from(merchants)
    .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
    .for('update');
  if (!merchant) return false;

  const [owner] = await db
    .select({ userId: merchantMembers.userId })
    .from(merchantMembers)
    .where(
      and(
        eq(merchantMembers.userId, userId),
        eq(merchantMembers.merchantId, merchantId),
        eq(merchantMembers.role, 'owner'),
      ),
    )
    .for('update');
  return owner !== undefined;
}

export function createMenuRepository(db: MenuDb) {
  return {
    async findPublicBySlug(slug: string) {
      const [merchant] = await db
        .select({ id: merchants.id, slug: merchants.slug })
        .from(merchants)
        .where(and(eq(merchants.slug, slug), eq(merchants.active, true)));
      return merchant ? readMenu(db, merchant.id, merchant.slug) : undefined;
    },

    async findManagedMenu(userId: string, merchantId: string) {
      const [owner] = await db
        .select({ merchantId: merchants.id })
        .from(merchants)
        .innerJoin(merchantMembers, eq(merchantMembers.merchantId, merchants.id))
        .innerJoin(users, eq(users.id, merchantMembers.userId))
        .where(
          and(
            eq(merchants.id, merchantId),
            eq(merchants.active, true),
            eq(merchantMembers.userId, userId),
            eq(merchantMembers.role, 'owner'),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            sql`${users.emailVerifiedAt} IS NOT NULL`,
          ),
        );
      return owner ? readMenu(db, merchantId, undefined, true) : undefined;
    },

    async findOwnedMenuItem(userId: string, merchantId: string, itemId: string) {
      const [item] = await db
        .select(itemColumns)
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .innerJoin(merchantMembers, eq(merchantMembers.merchantId, merchants.id))
        .innerJoin(users, eq(users.id, merchantMembers.userId))
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            eq(merchantMembers.userId, userId),
            eq(merchantMembers.role, 'owner'),
            eq(merchants.active, true),
            eq(users.role, 'customer'),
            isNull(users.deactivatedAt),
            sql`${users.emailVerifiedAt} IS NOT NULL`,
            isNull(menuItems.archivedAt),
          ),
        );
      return item;
    },

    async findMenuItemEmbeddingSource(itemId: string) {
      const [item] = await db
        .select({
          id: menuItems.id,
          name: menuItems.name,
          description: menuItems.description,
          tags: menuItems.tags,
        })
        .from(menuItems)
        .where(eq(menuItems.id, itemId));
      return item;
    },

    async listMenuItemsMissingEmbeddings(limit: number, afterId?: string) {
      return db
        .select({
          id: menuItems.id,
          name: menuItems.name,
          description: menuItems.description,
          tags: menuItems.tags,
        })
        .from(menuItems)
        .where(
          afterId === undefined
            ? isNull(menuItems.embedding)
            : and(isNull(menuItems.embedding), gt(menuItems.id, afterId)),
        )
        .orderBy(menuItems.id)
        .limit(limit);
    },

    async saveMenuItemEmbeddingIfCurrent(source: MenuItemEmbeddingSource, embedding: number[]) {
      const [updated] = await db
        .update(menuItems)
        .set({ embedding })
        .where(
          and(
            eq(menuItems.id, source.id),
            eq(menuItems.name, source.name),
            sql`${menuItems.description} IS NOT DISTINCT FROM ${source.description}`,
            eq(menuItems.tags, [...source.tags]),
            isNull(menuItems.embedding),
          ),
        )
        .returning({ id: menuItems.id });
      return updated !== undefined;
    },

    async lockOwnedMenu(userId: string, merchantId: string) {
      return lockOwnedMenu(db, userId, merchantId);
    },

    async createCategory(
      merchantId: string,
      input: { name: string; sortOrder?: number | undefined },
    ) {
      const [category] = await db
        .insert(menuCategories)
        .values({
          merchantId,
          name: input.name,
          ...(input.sortOrder !== undefined && { sortOrder: input.sortOrder }),
        })
        .onConflictDoNothing({ target: [menuCategories.merchantId, menuCategories.name] })
        .returning({
          id: menuCategories.id,
          name: menuCategories.name,
          sortOrder: menuCategories.sortOrder,
        });
      return category;
    },

    async hasCategoryName(merchantId: string, name: string, excludeCategoryId?: string) {
      const [category] = await db
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .where(
          and(
            eq(menuCategories.merchantId, merchantId),
            eq(menuCategories.name, name),
            ...(excludeCategoryId ? [sql`${menuCategories.id} <> ${excludeCategoryId}`] : []),
          ),
        );
      return category !== undefined;
    },

    async updateCategory(
      merchantId: string,
      categoryId: string,
      patch: { name?: string | undefined; sortOrder?: number | undefined },
    ) {
      const values = {
        ...(patch.name !== undefined && { name: patch.name }),
        ...(patch.sortOrder !== undefined && { sortOrder: patch.sortOrder }),
      };
      const [category] = await db
        .update(menuCategories)
        .set(values)
        .where(and(eq(menuCategories.id, categoryId), eq(menuCategories.merchantId, merchantId)))
        .returning({
          id: menuCategories.id,
          name: menuCategories.name,
          sortOrder: menuCategories.sortOrder,
        });
      return category;
    },

    async reorderCategories(merchantId: string, categoryIds: readonly string[]) {
      const found = await db
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .where(
          and(
            eq(menuCategories.merchantId, merchantId),
            inArray(menuCategories.id, [...categoryIds]),
          ),
        );
      if (found.length !== categoryIds.length) return false;
      for (const [sortOrder, id] of categoryIds.entries()) {
        await db.update(menuCategories).set({ sortOrder }).where(eq(menuCategories.id, id));
      }
      return true;
    },

    async createItem(
      merchantId: string,
      input: {
        categoryId: string;
        name: string;
        description?: string | null | undefined;
        priceCents: number;
        available?: boolean | undefined;
        tags: string[];
        sortOrder?: number | undefined;
      },
    ) {
      const [category] = await db
        .select({ id: menuCategories.id })
        .from(menuCategories)
        .where(
          and(eq(menuCategories.id, input.categoryId), eq(menuCategories.merchantId, merchantId)),
        );
      if (!category) return undefined;
      const [item] = await db
        .insert(menuItems)
        .values({
          merchantId,
          categoryId: input.categoryId,
          name: input.name,
          description: input.description ?? null,
          priceCents: input.priceCents,
          available: input.available,
          tags: input.tags,
          ...(input.sortOrder !== undefined && { sortOrder: input.sortOrder }),
        })
        .returning(itemColumns);
      return item;
    },

    async updateItem(
      merchantId: string,
      itemId: string,
      patch: {
        categoryId?: string | undefined;
        name?: string | undefined;
        description?: string | null | undefined;
        priceCents?: number | undefined;
        available?: boolean | undefined;
        tags?: string[] | undefined;
        sortOrder?: number | undefined;
      },
    ) {
      if (patch.categoryId) {
        const [category] = await db
          .select({ id: menuCategories.id })
          .from(menuCategories)
          .where(
            and(eq(menuCategories.id, patch.categoryId), eq(menuCategories.merchantId, merchantId)),
          );
        if (!category) return undefined;
      }
      const [previous] = await db
        .select({
          id: menuItems.id,
          name: menuItems.name,
          description: menuItems.description,
          tags: menuItems.tags,
        })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        )
        .for('update');
      if (!previous) return undefined;

      const embeddingTextChanged =
        (patch.name !== undefined && patch.name !== previous.name) ||
        (patch.description !== undefined && patch.description !== previous.description) ||
        (patch.tags !== undefined &&
          (patch.tags.length !== previous.tags.length ||
            patch.tags.some((tag, index) => tag !== previous.tags[index])));
      const values = {
        ...(patch.categoryId !== undefined && { categoryId: patch.categoryId }),
        ...(patch.name !== undefined && { name: patch.name }),
        ...(patch.description !== undefined && { description: patch.description }),
        ...(patch.priceCents !== undefined && { priceCents: patch.priceCents }),
        ...(patch.available !== undefined && { available: patch.available }),
        ...(patch.tags !== undefined && { tags: patch.tags }),
        ...(patch.sortOrder !== undefined && { sortOrder: patch.sortOrder }),
        ...(embeddingTextChanged && { embedding: null }),
      };
      const [item] = await db
        .update(menuItems)
        .set(values)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        )
        .returning(itemColumns);
      return item ? { item, embeddingTextChanged } : undefined;
    },

    async reorderItems(merchantId: string, categoryId: string, itemIds: readonly string[]) {
      const found = await db
        .select({ id: menuItems.id })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.merchantId, merchantId),
            eq(menuItems.categoryId, categoryId),
            isNull(menuItems.archivedAt),
            inArray(menuItems.id, [...itemIds]),
          ),
        );
      if (found.length !== itemIds.length) return false;
      for (const [sortOrder, id] of itemIds.entries()) {
        await db.update(menuItems).set({ sortOrder }).where(eq(menuItems.id, id));
      }
      return true;
    },

    async setAvailability(merchantId: string, itemId: string, available: boolean) {
      const [item] = await db
        .update(menuItems)
        .set({ available })
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        )
        .returning(itemColumns);
      return item;
    },

    async archiveMenuItem(merchantId: string, itemId: string, archivedAt: Date) {
      const [item] = await db
        .select({ id: menuItems.id })
        .from(menuItems)
        .where(and(eq(menuItems.id, itemId), eq(menuItems.merchantId, merchantId)))
        .for('update');
      if (!item) return false;
      await db
        .update(menuItems)
        .set({ archivedAt })
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        );
      await db
        .update(rewards)
        .set({ active: false })
        .where(
          and(
            eq(rewards.menuItemId, itemId),
            eq(rewards.merchantId, merchantId),
            eq(rewards.active, true),
          ),
        );
      return true;
    },

    async setItemPhoto(merchantId: string, itemId: string, photoPath: string | null) {
      const [previous] = await db
        .select({ photoPath: menuItems.photoUrl })
        .from(menuItems)
        .where(
          and(
            eq(menuItems.id, itemId),
            eq(menuItems.merchantId, merchantId),
            isNull(menuItems.archivedAt),
          ),
        )
        .for('update');
      if (!previous) return undefined;
      await db
        .update(menuItems)
        .set({ photoUrl: photoPath })
        .where(and(eq(menuItems.id, itemId), eq(menuItems.merchantId, merchantId)));
      return previous.photoPath;
    },
  };
}

export type MenuRepository = ReturnType<typeof createMenuRepository>;
export type MenuTransactionRepository = Pick<
  MenuRepository,
  | 'lockOwnedMenu'
  | 'createCategory'
  | 'hasCategoryName'
  | 'updateCategory'
  | 'reorderCategories'
  | 'createItem'
  | 'updateItem'
  | 'reorderItems'
  | 'setAvailability'
  | 'archiveMenuItem'
  | 'setItemPhoto'
>;
export type MenuItemRecord = ItemRow;
