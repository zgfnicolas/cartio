import { z } from 'zod';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantImagesResponseSchema,
  merchantPriceRangeSchema,
  merchantSlugSchema,
  merchantTypeSchema,
} from './merchants.ts';
import { scoreMatchesReviewCount, scoreMismatchMessage, scoreSummaryFields } from './score.ts';

// Recompensa destacada visible en el catálogo público (la más accesible activa, RN-26).
export const merchantFeaturedRewardSchema = z.strictObject({
  name: z.string().min(1),
  stampCost: z.int().min(1).max(50),
});

// Tarjeta de un comercio en los listados; Puntuación visible desde 3 reseñas (RN-14).
export const merchantCardFields = {
  id: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string(),
  typeSlug: merchantTypeSchema,
  address: z.string(),
  priceRange: merchantPriceRangeSchema,
  ...merchantImagesResponseSchema.shape,
  ...scoreSummaryFields,
  openNow: z.boolean(),
  featuredReward: merchantFeaturedRewardSchema.nullable().optional(),
};

export { scoreMatchesReviewCount, scoreMismatchMessage };

export const merchantCardSchema = z
  .strictObject(merchantCardFields)
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

// Listas en la query separadas por coma (priceRange=1,2), sin repetir valores.
const commaSeparatedList = z
  .string()
  .transform((value) => value.split(',').map((part) => part.trim()));
const hasNoRepeatedValues = (values: readonly unknown[]) => new Set(values).size === values.length;

export const CATALOG_SEARCH_MAX_LENGTH = 80;

export const merchantSearchQuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(CATALOG_SEARCH_MAX_LENGTH)
  .refine((value) => !value.includes('\0'), 'No incluyas caracteres nulos')
  .optional();

export const merchantCatalogQueryFields = {
  q: merchantSearchQuerySchema,
  type: merchantTypeSchema.optional(),
  openNow: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  // RN-14: Puntuación mínima en pasos de media estrella; deja afuera a los "Nuevo".
  minScore: z.coerce
    .number()
    .min(1)
    .max(5)
    .refine((value) => Number.isInteger(value * 2), 'Usá pasos de media estrella')
    .optional(),
  priceRange: commaSeparatedList
    .pipe(
      z
        .array(z.string().transform(Number).pipe(merchantPriceRangeSchema))
        .min(1)
        .max(4)
        .refine(hasNoRepeatedValues, 'No repitas valores'),
    )
    .optional(),
  tags: commaSeparatedList
    .pipe(
      z.array(menuItemTagSchema).min(1).max(5).refine(hasNoRepeatedValues, 'No repitas valores'),
    )
    .optional(),
};

export const merchantListQuerySchema = z.strictObject({
  ...merchantCatalogQueryFields,
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const merchantListResponseSchema = z.strictObject({
  items: z.array(merchantCardSchema),
  nextCursor: z.string().nullable(),
});

// Resumen de categorías de comercios desde merchant_types con conteos activos/abiertos.
export const merchantCategorySummarySchema = z.strictObject({
  slug: merchantTypeSchema,
  name: z.string().min(1),
  activeCount: z.int().nonnegative(),
  openCount: z.int().nonnegative(),
});

// Mejor comercio abierto ahora de una categoría (sin exponer señales internas de desempate).
export const merchantCategoryLeaderSchema = z.strictObject({
  category: z.strictObject({
    slug: merchantTypeSchema,
    name: z.string().min(1),
  }),
  merchant: merchantCardSchema,
});

export const merchantCategoryLeadersResponseSchema = z.strictObject({
  categories: z.array(merchantCategorySummarySchema),
  leaders: z.array(merchantCategoryLeaderSchema),
  stampsPodium: z.array(merchantCardSchema).max(3),
});

export type MerchantFeaturedReward = z.infer<typeof merchantFeaturedRewardSchema>;
export type MerchantCard = z.infer<typeof merchantCardSchema>;
export type MerchantListQuery = z.infer<typeof merchantListQuerySchema>;
export type MerchantListResponse = z.infer<typeof merchantListResponseSchema>;
export type MerchantCategorySummary = z.infer<typeof merchantCategorySummarySchema>;
export type MerchantCategoryLeader = z.infer<typeof merchantCategoryLeaderSchema>;
export type MerchantCategoryLeadersResponse = z.infer<typeof merchantCategoryLeadersResponseSchema>;
