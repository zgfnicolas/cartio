import { z } from 'zod';
import { menuItemTagSchema } from './menu.ts';
import { merchantFeaturedRewardSchema } from './merchants-listing.ts';
import { merchantPriceRangeSchema, merchantSlugSchema, merchantTypeSchema } from './merchants.ts';
import { scoreMatchesReviewCount, scoreMismatchMessage, scoreSummaryFields } from './score.ts';

export const MENU_ITEM_CATALOG_SORTS = ['score', 'price_asc', 'price_desc'] as const;
export const menuItemCatalogSortSchema = z.enum(MENU_ITEM_CATALOG_SORTS);

export const menuItemCatalogQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine((value) => !value.includes('\0'), 'No incluyas caracteres nulos')
    .optional(),
  merchantType: merchantTypeSchema.optional(),
  tag: menuItemTagSchema.optional(),
  maxPriceCents: z.coerce.number().int().min(0).max(2_147_483_647).optional(),
  openNow: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  sort: menuItemCatalogSortSchema.default('score'),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(30).default(12),
});

export const publicMenuItemMerchantSchema = z.strictObject({
  id: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string(),
  typeSlug: merchantTypeSchema,
  address: z.string(),
  priceRange: merchantPriceRangeSchema,
  logoUrl: z.url().nullable(),
  openNow: z.boolean(),
  featuredReward: merchantFeaturedRewardSchema.nullable(),
});

export const publicMenuItemCardSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string(),
    description: z.string().nullable(),
    priceCents: z.int().nonnegative(),
    photoUrl: z.url().nullable(),
    tags: z.array(menuItemTagSchema),
    categoryName: z.string(),
    ...scoreSummaryFields,
    merchant: publicMenuItemMerchantSchema,
  })
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const publicMenuItemCatalogResponseSchema = z.strictObject({
  items: z.array(publicMenuItemCardSchema),
  nextCursor: z.string().nullable(),
});

export type MenuItemCatalogSort = z.infer<typeof menuItemCatalogSortSchema>;
export type MenuItemCatalogQuery = z.infer<typeof menuItemCatalogQuerySchema>;
export type PublicMenuItemMerchant = z.infer<typeof publicMenuItemMerchantSchema>;
export type PublicMenuItemCard = z.infer<typeof publicMenuItemCardSchema>;
export type PublicMenuItemCatalogResponse = z.infer<typeof publicMenuItemCatalogResponseSchema>;
