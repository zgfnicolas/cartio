import { z } from 'zod';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantImagesResponseSchema,
  merchantPriceRangeSchema,
  merchantSlugSchema,
  merchantTypeSchema,
} from './merchants.ts';

// Tarjeta de un comercio en los listados; Puntuación visible desde 3 reseñas (RN-14).
export const merchantCardFields = {
  id: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string(),
  typeSlug: merchantTypeSchema,
  address: z.string(),
  priceRange: merchantPriceRangeSchema,
  ...merchantImagesResponseSchema.shape,
  averageScore: z.number().min(1).max(5).nullable(),
  reviewCount: z.int().nonnegative(),
  isNew: z.boolean(),
  openNow: z.boolean(),
};

export function scoreMatchesReviewCount({
  isNew,
  reviewCount,
  averageScore,
}: {
  isNew: boolean;
  reviewCount: number;
  averageScore: number | null;
}): boolean {
  return isNew
    ? reviewCount < 3 && averageScore === null
    : reviewCount >= 3 && averageScore !== null;
}

export const scoreMismatchMessage =
  'La puntuación y la marca Nuevo tienen que coincidir con la cantidad de reseñas';

export const merchantCardSchema = z
  .strictObject(merchantCardFields)
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

// Listas en la query separadas por coma (priceRange=1,2), sin repetir valores.
const commaSeparatedList = z
  .string()
  .transform((value) => value.split(',').map((part) => part.trim()));
const hasNoRepeatedValues = (values: readonly unknown[]) => new Set(values).size === values.length;

export const merchantListQuerySchema = z.strictObject({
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
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const merchantListResponseSchema = z.strictObject({
  items: z.array(merchantCardSchema),
  nextCursor: z.string().nullable(),
});

export type MerchantCard = z.infer<typeof merchantCardSchema>;
export type MerchantListQuery = z.infer<typeof merchantListQuerySchema>;
export type MerchantListResponse = z.infer<typeof merchantListResponseSchema>;
