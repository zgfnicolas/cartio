import { z } from 'zod';

export const redemptionStatusSchema = z.enum(['pending', 'delivered', 'expired', 'cancelled']);

export const redemptionCodeSchema = z.string().regex(/^[0-9]{6}$/);

export const redemptionIdempotencyKeySchema = z.string().min(8).max(100);

export const createRedemptionRequestSchema = z.strictObject({
  rewardId: z.uuid(),
});

export const customerRedemptionsQuerySchema = z.strictObject({
  merchantId: z.uuid().optional(),
  status: redemptionStatusSchema.optional(),
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const redemptionItemParamsSchema = z.strictObject({
  redemptionId: z.uuid(),
});

export const redemptionResponseSchema = z.strictObject({
  id: z.uuid(),
  merchant: z.strictObject({ id: z.uuid(), name: z.string() }),
  reward: z.strictObject({ id: z.uuid(), name: z.string() }),
  stampCost: z.number().int().min(1).max(50),
  code: redemptionCodeSchema,
  status: redemptionStatusSchema,
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
  cancelledAt: z.iso.datetime().nullable(),
});

export const customerRedemptionsListResponseSchema = z.strictObject({
  items: z.array(redemptionResponseSchema),
  nextCursor: z.string().nullable(),
});

export type RedemptionStatus = z.infer<typeof redemptionStatusSchema>;
export type CreateRedemptionRequest = z.infer<typeof createRedemptionRequestSchema>;
export type CustomerRedemptionsQuery = z.infer<typeof customerRedemptionsQuerySchema>;
export type RedemptionResponse = z.infer<typeof redemptionResponseSchema>;
export type CustomerRedemptionsListResponse = z.infer<typeof customerRedemptionsListResponseSchema>;
