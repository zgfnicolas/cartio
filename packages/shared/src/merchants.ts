import { z } from 'zod';

export const merchantSlugSchema = z.string().regex(/^[a-z0-9-]+$/);
export const merchantTypeSchema = z.enum([
  'restaurant',
  'cafe',
  'ice_cream_shop',
  'fast_food',
  'bakery',
]);
export const merchantLocationSchema = z.strictObject({
  longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90),
});
export const merchantPriceRangeSchema = z.int().min(1).max(4);
export const merchantAddressSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => !value.includes('\0'));

export const merchantServiceSchema = z.enum([
  'takeaway',
  'delivery',
  'wifi',
  'outdoor_seating',
  'accessible',
  'parking',
]);
export const merchantPaymentMethodSchema = z.enum(['cash', 'debit', 'credit', 'transfer']);

const clockTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Usá el formato HH:mm');
export const openingHoursSchema = z
  .strictObject({
    dayOfWeek: z.int().min(0).max(6),
    opensAt: clockTimeSchema,
    closesAt: clockTimeSchema,
  })
  .refine(({ opensAt, closesAt }) => opensAt !== closesAt || opensAt === '00:00', {
    path: ['closesAt'],
    message: 'La apertura y el cierre tienen que ser distintos, salvo para abrir las 24 h',
  });

const optionalProfileTextSchema = z
  .string()
  .trim()
  .min(1)
  .refine((value) => !value.includes('\0'))
  .nullable();
const socialLinksSchema = z.record(z.string().min(1), z.url({ protocol: /^https?$/ }));
const profileFields = {
  description: optionalProfileTextSchema,
  address: merchantAddressSchema,
  location: merchantLocationSchema,
  phone: optionalProfileTextSchema,
  whatsapp: optionalProfileTextSchema,
  socialLinks: socialLinksSchema,
  priceRange: merchantPriceRangeSchema,
  services: z.array(merchantServiceSchema),
  paymentMethods: z.array(merchantPaymentMethodSchema),
};

export const updateMerchantProfileRequestSchema = z
  .strictObject(profileFields)
  .partial()
  .refine(
    (patch) => Object.keys(patch).length > 0,
    'Indicá al menos un dato del perfil para cambiar',
  );

export const merchantImageKindSchema = z.enum(['logo', 'cover']);
export const merchantImagesResponseSchema = z.strictObject({
  logoUrl: z.url().nullable(),
  coverUrl: z.url().nullable(),
});

export const merchantProfileResponseSchema = z.strictObject({
  id: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string(),
  typeSlug: merchantTypeSchema,
  ...profileFields,
  ...merchantImagesResponseSchema.shape,
  openingHours: z.array(openingHoursSchema),
});

export type UpdateMerchantProfileRequest = z.infer<typeof updateMerchantProfileRequestSchema>;
export type MerchantProfileResponse = z.infer<typeof merchantProfileResponseSchema>;
export type MerchantImageKind = z.infer<typeof merchantImageKindSchema>;
