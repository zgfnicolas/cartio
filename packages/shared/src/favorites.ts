import { z } from 'zod';
import {
  merchantCardFields,
  scoreMatchesReviewCount,
  scoreMismatchMessage,
} from './merchants-listing.ts';

export const favoriteMerchantParamsSchema = z.strictObject({
  merchantId: z.uuid(),
});

// Tarjeta básica de un comercio favorito; Puntuación visible desde 3 reseñas (RN-14).
export const favoriteMerchantSchema = z
  .strictObject({
    ...merchantCardFields,
    favoritedAt: z.iso.datetime(),
  })
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const favoriteListResponseSchema = z.strictObject({
  items: z.array(favoriteMerchantSchema),
});

export type FavoriteMerchantParams = z.infer<typeof favoriteMerchantParamsSchema>;
export type FavoriteMerchant = z.infer<typeof favoriteMerchantSchema>;
export type FavoriteListResponse = z.infer<typeof favoriteListResponseSchema>;
