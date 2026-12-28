import { z } from 'zod';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantLocationSchema,
  merchantPriceRangeSchema,
  merchantTypeSchema,
} from './merchants.ts';
import {
  merchantCardFields,
  merchantSearchQuerySchema,
  scoreMatchesReviewCount,
  scoreMismatchMessage,
} from './merchants-listing.ts';

export const NEARBY_MIN_RADIUS_METERS = 100;
export const NEARBY_DEFAULT_RADIUS_METERS = 10_000;
export const NEARBY_MAX_RADIUS_METERS = 20_000;

export type MerchantLocation = z.infer<typeof merchantLocationSchema>;

const round3Decimals = (value: number) => Math.round(value * 1000) / 1000 || 0;

// Redondea a 3 decimales (~111 m de latitud, ~99 m de longitud en Corrientes) para no exponer
// la ubicación exacta del usuario.
export function roundLocationTo100m(location: MerchantLocation): MerchantLocation {
  return {
    longitude: round3Decimals(location.longitude),
    latitude: round3Decimals(location.latitude),
  };
}

const hasNoRepeatedValues = (values: readonly unknown[]) => new Set(values).size === values.length;

export const nearbyMerchantsRequestSchema = z.strictObject({
  location: merchantLocationSchema,
  radiusMeters: z
    .int()
    .min(NEARBY_MIN_RADIUS_METERS)
    .max(NEARBY_MAX_RADIUS_METERS)
    .default(NEARBY_DEFAULT_RADIUS_METERS),
  q: merchantSearchQuerySchema,
  type: merchantTypeSchema.optional(),
  openNow: z.boolean().optional(),
  // RN-14: Puntuación mínima en pasos de media estrella; deja afuera a los "Nuevo".
  minScore: z
    .number()
    .min(1)
    .max(5)
    .refine((value) => Number.isInteger(value * 2), 'Usá pasos de media estrella')
    .optional(),
  priceRange: z
    .array(merchantPriceRangeSchema)
    .min(1)
    .max(4)
    .refine(hasNoRepeatedValues, 'No repitas valores')
    .optional(),
  tags: z
    .array(menuItemTagSchema)
    .min(1)
    .max(5)
    .refine(hasNoRepeatedValues, 'No repitas valores')
    .optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.int().min(1).max(50).default(20),
});

export const nearbyMerchantCardSchema = z
  .strictObject({
    ...merchantCardFields,
    distanceMeters: z.int().min(0),
  })
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const nearbyMerchantsResponseSchema = z.strictObject({
  items: z.array(nearbyMerchantCardSchema),
  nextCursor: z.string().nullable(),
});

export type NearbyMerchantCard = z.infer<typeof nearbyMerchantCardSchema>;
export type NearbyMerchantsRequest = z.infer<typeof nearbyMerchantsRequestSchema>;
export type NearbyMerchantsResponse = z.infer<typeof nearbyMerchantsResponseSchema>;
