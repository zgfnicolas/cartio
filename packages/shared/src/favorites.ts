import { z } from 'zod';
import {
  merchantImagesResponseSchema,
  merchantPriceRangeSchema,
  merchantSlugSchema,
  merchantTypeSchema,
} from './merchants.ts';

export const favoriteMerchantParamsSchema = z.strictObject({
  merchantId: z.uuid(),
});

// Tarjeta básica de un comercio favorito; Puntuación visible desde 3 reseñas (RN-14).
export const favoriteMerchantSchema = z
  .strictObject({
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
    favoritedAt: z.iso.datetime(),
  })
  .refine(
    ({ isNew, reviewCount, averageScore }) =>
      isNew ? reviewCount < 3 && averageScore === null : reviewCount >= 3 && averageScore !== null,
    'La puntuación y la marca Nuevo tienen que coincidir con la cantidad de reseñas',
  );

export const favoriteListResponseSchema = z.strictObject({
  items: z.array(favoriteMerchantSchema),
});

export type FavoriteMerchantParams = z.infer<typeof favoriteMerchantParamsSchema>;
export type FavoriteMerchant = z.infer<typeof favoriteMerchantSchema>;
export type FavoriteListResponse = z.infer<typeof favoriteListResponseSchema>;
