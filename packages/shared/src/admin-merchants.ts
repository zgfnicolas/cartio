import { z } from 'zod';
import { emailSchema } from './auth.ts';

const merchantTypeSchema = z.enum(['restaurant', 'cafe', 'ice_cream_shop', 'fast_food', 'bakery']);
const clockTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, 'Usá el formato HH:mm');
const openingHoursSchema = z
  .strictObject({
    dayOfWeek: z.int().min(0).max(6),
    opensAt: clockTimeSchema,
    closesAt: clockTimeSchema,
  })
  .refine(({ opensAt, closesAt }) => opensAt !== closesAt || opensAt === '00:00', {
    path: ['closesAt'],
    message: 'La apertura y el cierre tienen que ser distintos, salvo para abrir las 24 h',
  });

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
  address: z
    .string()
    .trim()
    .min(1)
    .refine((value) => !value.includes('\0')),
  location: z.strictObject({
    longitude: z.number().min(-180).max(180),
    latitude: z.number().min(-90).max(90),
  }),
  priceRange: z.int().min(1).max(4),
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
