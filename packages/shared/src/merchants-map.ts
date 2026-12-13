import { z } from 'zod';
import { merchantLocationSchema } from './merchants.ts';
import {
  merchantCardFields,
  merchantCatalogQueryFields,
  scoreMatchesReviewCount,
  scoreMismatchMessage,
} from './merchants-listing.ts';

export const MAP_MAX_SPAN_DEGREES = 1;
export const MAP_DEFAULT_LIMIT = 100;
export const MAP_MAX_LIMIT = 200;

// Evita que `z.coerce.number()` convierta "" o espacios en 0 (que es coordenada válida).
const finiteQueryCoordinate = (min: number, max: number) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? Number.NaN : value),
    z.coerce.number().finite().min(min).max(max),
  );

export const merchantMapQuerySchema = z
  .strictObject({
    west: finiteQueryCoordinate(-180, 180),
    south: finiteQueryCoordinate(-90, 90),
    east: finiteQueryCoordinate(-180, 180),
    north: finiteQueryCoordinate(-90, 90),
    ...merchantCatalogQueryFields,
    limit: z.coerce.number().int().min(1).max(MAP_MAX_LIMIT).default(MAP_DEFAULT_LIMIT),
  })
  .superRefine((value, ctx) => {
    if (value.west >= value.east) {
      ctx.addIssue({
        code: 'custom',
        path: ['east'],
        message: 'El borde este tiene que ser mayor que el oeste',
      });
    }
    if (value.south >= value.north) {
      ctx.addIssue({
        code: 'custom',
        path: ['north'],
        message: 'El borde norte tiene que ser mayor que el sur',
      });
    }
    if (
      value.east - value.west > MAP_MAX_SPAN_DEGREES ||
      value.north - value.south > MAP_MAX_SPAN_DEGREES
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['east'],
        message: 'El área del mapa es demasiado grande',
      });
    }
  });

export const merchantMapPinSchema = z
  .strictObject({
    ...merchantCardFields,
    location: merchantLocationSchema,
  })
  .refine(scoreMatchesReviewCount, scoreMismatchMessage);

export const merchantMapResponseSchema = z.strictObject({
  items: z.array(merchantMapPinSchema),
  truncated: z.boolean(),
});

export type MerchantMapQuery = z.infer<typeof merchantMapQuerySchema>;
export type MerchantMapPin = z.infer<typeof merchantMapPinSchema>;
export type MerchantMapResponse = z.infer<typeof merchantMapResponseSchema>;
