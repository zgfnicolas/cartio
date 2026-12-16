import { z } from 'zod';
import { emailSchema } from './auth.ts';
import {
  merchantAddressSchema,
  merchantBaseProfileFields,
  merchantLocationSchema,
  merchantPaymentMethodSchema,
  merchantPriceRangeSchema,
  merchantServiceSchema,
  merchantSlugSchema,
  merchantTypeSchema,
  openingHoursListSchema,
  optionalProfileTextSchema,
  socialLinksSchema,
} from './merchants.ts';

const merchantNameSchema = z
  .string()
  .trim()
  .refine((name) => {
    const length = [...name].length;
    return !name.includes('\0') && length >= 2 && length <= 80;
  }, 'Usá un nombre de 2 a 80 caracteres')
  .meta({ minLength: 2, maxLength: 80 });

export const createMerchantRequestSchema = z.strictObject({
  name: merchantNameSchema,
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

export const adminMerchantOwnerSchema = z.strictObject({
  id: z.uuid(),
  name: z.string(),
  email: z.email(),
});

export const adminMerchantListQuerySchema = z.strictObject({
  active: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  search: z.string().trim().min(1).max(80).optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminMerchantSummarySchema = z.strictObject({
  id: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string(),
  typeSlug: merchantTypeSchema,
  address: z.string(),
  priceRange: merchantPriceRangeSchema,
  active: z.boolean(),
  owner: adminMerchantOwnerSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const adminMerchantListResponseSchema = z.strictObject({
  items: z.array(adminMerchantSummarySchema),
  nextCursor: z.string().nullable(),
  counts: z.strictObject({
    active: z.number().int().nonnegative(),
    inactive: z.number().int().nonnegative(),
  }),
});

export const adminMerchantDetailSchema = z.strictObject({
  ...merchantBaseProfileFields,
  active: z.boolean(),
  stampExpirationDays: z.int().min(30).max(365),
  owner: adminMerchantOwnerSchema.nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export const updateAdminMerchantRequestSchema = z
  .strictObject({
    name: merchantNameSchema,
    typeSlug: merchantTypeSchema,
    description: optionalProfileTextSchema,
    address: merchantAddressSchema,
    location: merchantLocationSchema,
    phone: optionalProfileTextSchema,
    whatsapp: optionalProfileTextSchema,
    socialLinks: socialLinksSchema,
    priceRange: merchantPriceRangeSchema,
    services: z.array(merchantServiceSchema),
    paymentMethods: z.array(merchantPaymentMethodSchema),
    openingHours: openingHoursListSchema.min(1),
  })
  .partial()
  .refine(
    (patch) => Object.keys(patch).length > 0,
    'Indicá al menos un dato del comercio para cambiar',
  );

export const transferMerchantRequestSchema = z.strictObject({
  ownerEmail: emailSchema,
});

export type CreateMerchantRequest = z.infer<typeof createMerchantRequestSchema>;
export type CreateMerchantResponse = z.infer<typeof createMerchantResponseSchema>;
export type AdminMerchantOwner = z.infer<typeof adminMerchantOwnerSchema>;
export type AdminMerchantListQuery = z.infer<typeof adminMerchantListQuerySchema>;
export type AdminMerchantSummary = z.infer<typeof adminMerchantSummarySchema>;
export type AdminMerchantListResponse = z.infer<typeof adminMerchantListResponseSchema>;
export type AdminMerchantDetail = z.infer<typeof adminMerchantDetailSchema>;
export type UpdateAdminMerchantRequest = z.infer<typeof updateAdminMerchantRequestSchema>;
export type TransferMerchantRequest = z.infer<typeof transferMerchantRequestSchema>;
