import { z } from 'zod';

export const visitHistoryQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

// RN-25: el panel del dueño pide solo las visitas que todavía se pueden anular.
export const merchantVisitHistoryQuerySchema = visitHistoryQuerySchema.extend({
  window: z.literal('24h').optional(),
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

export const merchantVisitSchema = visitHistoryItemSchema.extend({
  customerName: z.string(),
  method: z.enum(['customer_shows', 'customer_scans']),
  staffName: z.string(),
  hasReview: z.boolean(),
  stampRedeemed: z.boolean(),
  voidReason: z.string().nullable(),
});

export const merchantVisitHistoryResponseSchema = z.strictObject({
  items: z.array(merchantVisitSchema),
  nextCursor: z.string().nullable(),
});

export type VisitHistoryQuery = z.infer<typeof visitHistoryQuerySchema>;
export type MerchantVisitHistoryQuery = z.infer<typeof merchantVisitHistoryQuerySchema>;
export type MerchantVisit = z.infer<typeof merchantVisitSchema>;
