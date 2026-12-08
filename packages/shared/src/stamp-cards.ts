import { z } from 'zod';

export const stampCardsQuerySchema = z.strictObject({});

export const stampCardsResponseSchema = z.strictObject({
  items: z.array(
    z.strictObject({
      merchant: z.strictObject({ id: z.uuid(), name: z.string(), active: z.boolean() }),
      balance: z.number().int().nonnegative(),
      nextExpirationAt: z.iso.datetime().nullable(),
      rewards: z.array(
        z.strictObject({
          id: z.uuid(),
          name: z.string(),
          stampCost: z.number().int().min(1).max(50),
          stampsNeeded: z.number().int().nonnegative(),
        }),
      ),
    }),
  ),
});

export type StampCardsResponse = z.infer<typeof stampCardsResponseSchema>;
