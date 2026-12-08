import { z } from 'zod';

export const visitHistoryQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const visitHistoryItemSchema = z.strictObject({
  visitId: z.uuid(),
  createdAt: z.iso.datetime(),
  businessDate: z.iso.date(),
  voided: z.boolean(),
});

export const customerVisitHistoryResponseSchema = z.strictObject({
  items: z.array(
    visitHistoryItemSchema.extend({
      merchant: z.strictObject({ id: z.uuid(), name: z.string() }),
    }),
  ),
  nextCursor: z.string().nullable(),
});

export const merchantVisitHistoryResponseSchema = z.strictObject({
  items: z.array(visitHistoryItemSchema),
  nextCursor: z.string().nullable(),
});

export type VisitHistoryQuery = z.infer<typeof visitHistoryQuerySchema>;
