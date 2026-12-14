import { z } from 'zod';
import { scoreMatchesReviewCount, scoreMismatchMessage, scoreSummaryFields } from './score.ts';

export const menuItemTagSchema = z.enum([
  'gluten_free',
  'vegan',
  'vegetarian',
  'spicy',
  'lactose_free',
]);

const menuNameSchema = (maxLength: number) =>
  z
    .string()
    .trim()
    .refine((value) => [...value].length >= 1 && [...value].length <= maxLength)
    .refine((value) => !value.includes('\0'));
const sortOrderSchema = z.int().min(0).max(32_767);
const uniqueIdsSchema = z
  .array(z.uuid())
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length);

export const createMenuCategoryRequestSchema = z.strictObject({
  name: menuNameSchema(60),
  sortOrder: sortOrderSchema.optional(),
});

export const updateMenuCategoryRequestSchema = z
  .strictObject({
    name: menuNameSchema(60).optional(),
    sortOrder: sortOrderSchema.optional(),
  })
  .refine((input) => Object.keys(input).length > 0);

export const reorderMenuCategoriesRequestSchema = z.strictObject({
  categoryIds: uniqueIdsSchema,
});

const itemFields = {
  categoryId: z.uuid(),
  name: menuNameSchema(80),
  description: z
    .string()
    .trim()
    .max(1000)
    .refine((value) => !value.includes('\0'))
    .nullable(),
  priceCents: z.int().min(0).max(2_147_483_647),
  available: z.boolean(),
  tags: z
    .array(menuItemTagSchema)
    .max(5)
    .refine((tags) => new Set(tags).size === tags.length),
  sortOrder: sortOrderSchema,
};

export const createMenuItemRequestSchema = z.strictObject({
  ...itemFields,
  description: itemFields.description.optional(),
  tags: itemFields.tags.optional().default([]),
  sortOrder: itemFields.sortOrder.optional(),
  available: itemFields.available.optional(),
});

export const updateMenuItemRequestSchema = z
  .strictObject({
    categoryId: itemFields.categoryId.optional(),
    name: itemFields.name.optional(),
    description: itemFields.description.optional(),
    priceCents: itemFields.priceCents.optional(),
    available: itemFields.available.optional(),
    tags: itemFields.tags.optional(),
    sortOrder: itemFields.sortOrder.optional(),
  })
  .refine((input) => Object.keys(input).length > 0);

export const reorderMenuItemsRequestSchema = z.strictObject({ itemIds: uniqueIdsSchema });
export const setMenuItemAvailabilityRequestSchema = z.strictObject({ available: z.boolean() });

const menuItemResponseFields = {
  id: z.uuid(),
  categoryId: z.uuid(),
  name: z.string(),
  description: z.string().nullable(),
  priceCents: z.int().nonnegative(),
  photoUrl: z.url().nullable(),
  tags: z.array(menuItemTagSchema),
  available: z.boolean(),
  sortOrder: sortOrderSchema,
  ...scoreSummaryFields,
};

export const menuItemResponseSchema = z
  .strictObject(menuItemResponseFields)
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const menuCategorySummaryResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  sortOrder: sortOrderSchema,
});

export const managedMenuItemResponseSchema = z
  .strictObject({
    ...menuItemResponseFields,
    archivedAt: z.iso.datetime({ offset: true }).nullable(),
  })
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const menuCategoryResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  sortOrder: sortOrderSchema,
  items: z.array(menuItemResponseSchema),
});

export const managedMenuCategoryResponseSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  sortOrder: sortOrderSchema,
  items: z.array(managedMenuItemResponseSchema),
});

export const menuResponseSchema = z.strictObject({
  merchantId: z.uuid(),
  slug: z.string(),
  categories: z.array(menuCategoryResponseSchema),
});

export const managedMenuResponseSchema = z.strictObject({
  merchantId: z.uuid(),
  categories: z.array(managedMenuCategoryResponseSchema),
});

export const menuItemPhotoResponseSchema = z.strictObject({ photoUrl: z.url().nullable() });

export type CreateMenuCategoryRequest = z.infer<typeof createMenuCategoryRequestSchema>;
export type UpdateMenuCategoryRequest = z.infer<typeof updateMenuCategoryRequestSchema>;
export type ReorderMenuCategoriesRequest = z.infer<typeof reorderMenuCategoriesRequestSchema>;
export type CreateMenuItemRequest = z.infer<typeof createMenuItemRequestSchema>;
export type UpdateMenuItemRequest = z.infer<typeof updateMenuItemRequestSchema>;
export type ReorderMenuItemsRequest = z.infer<typeof reorderMenuItemsRequestSchema>;
export type MenuResponse = z.infer<typeof menuResponseSchema>;
export type ManagedMenuResponse = z.infer<typeof managedMenuResponseSchema>;
