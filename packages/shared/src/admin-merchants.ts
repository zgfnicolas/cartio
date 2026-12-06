import { z } from 'zod';
import { emailSchema } from './auth.ts';
import {
  merchantAddressSchema,
  merchantLocationSchema,
  merchantPriceRangeSchema,
  merchantTypeSchema,
  openingHoursListSchema,
} from './merchants.ts';

export const createMerchantRequestSchema = z.strictObject({
  name: z
    .string()
    .trim()
    .refine((name) => {
      const length = [...name].length;
      return !name.includes('\0') && length >= 2 && length <= 80;
    }, 'Usá un nombre de 2 a 80 caracteres')
    .meta({ minLength: 2, maxLength: 80 }),
  typeSlug: merchantTypeSchema,
  address: merchantAddressSchema,
  location: merchantLocationSchema,
  priceRange: merchantPriceRangeSchema,
  openingHours: openingHoursListSchema.min(1),
  ownerEmail: emailSchema,
});

export const createMerchantResponseSchema = z.strictObject({
  id: z.uuid(),
  slug: z.string(),
  name: z.string(),
  active: z.literal(true),
  ownerId: z.uuid(),
  stampExpirationDays: z.literal(180),
});

export type CreateMerchantRequest = z.infer<typeof createMerchantRequestSchema>;
export type CreateMerchantResponse = z.infer<typeof createMerchantResponseSchema>;
