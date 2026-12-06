import { z } from 'zod';
import { emailSchema } from './auth.ts';
import {
  merchantAddressSchema,
  merchantLocationSchema,
  merchantPriceRangeSchema,
  merchantTypeSchema,
  openingHoursSchema,
} from './merchants.ts';

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

function hasNoOverlaps(hours: readonly z.infer<typeof openingHoursSchema>[]): boolean {
  // RN-41: una franja nocturna ocupa también parte del día siguiente, incluso de sábado a domingo.
  const ranges = hours.flatMap(({ dayOfWeek, opensAt, closesAt }) => {
    const day = dayOfWeek * MINUTES_PER_DAY;
    const start = day + toMinutes(opensAt);
    let end = day + toMinutes(closesAt);
    if (end <= start) end += MINUTES_PER_DAY;
    return end <= MINUTES_PER_WEEK
      ? [{ start, end }]
      : [
          { start, end: MINUTES_PER_WEEK },
          { start: 0, end: end - MINUTES_PER_WEEK },
        ];
  });
  ranges.sort((first, second) => first.start - second.start);
  let previousEnd = 0;
  for (const { start, end } of ranges) {
    if (start < previousEnd) return false;
    previousEnd = end;
  }
  return true;
}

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
  openingHours: z
    .array(openingHoursSchema)
    .min(1)
    .refine(hasNoOverlaps, 'Los horarios no pueden superponerse'),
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
