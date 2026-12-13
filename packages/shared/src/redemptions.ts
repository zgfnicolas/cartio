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

// Modo caja (HU-14, RN-07, RN-09).
export const cashierRedemptionCodeRequestSchema = z.strictObject({
  code: redemptionCodeSchema,
});

// Lista de pendientes solo para consultar: nunca expone el código de 6 dígitos (RN-07).
export const cashierPendingRedemptionItemSchema = z.strictObject({
  id: z.uuid(),
  reward: z.strictObject({ id: z.uuid(), name: z.string() }),
  stampCost: z.number().int().min(1).max(50),
  customerFirstName: z.string().min(1),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
});

export const cashierPendingRedemptionsResponseSchema = z.strictObject({
  items: z.array(cashierPendingRedemptionItemSchema),
});

export const cashierRedemptionPreviewResponseSchema = z.strictObject({
  id: z.uuid(),
  code: redemptionCodeSchema,
  reward: z.strictObject({ id: z.uuid(), name: z.string() }),
  stampCost: z.number().int().min(1).max(50),
  customerFirstName: z.string().min(1),
  expiresAt: z.iso.datetime(),
});

export const cashierRedemptionDeliverResponseSchema = z.strictObject({
  id: z.uuid(),
  merchantId: z.uuid(),
  reward: z.strictObject({ id: z.uuid(), name: z.string() }),
  stampCost: z.number().int().min(1).max(50),
  customerFirstName: z.string().min(1),
  status: z.literal('delivered'),
  deliveredAt: z.iso.datetime(),
  deliveredBy: z.uuid(),
  consumedStamps: z.number().int().min(1).max(50),
});

export type RedemptionStatus = z.infer<typeof redemptionStatusSchema>;
export type CreateRedemptionRequest = z.infer<typeof createRedemptionRequestSchema>;
export type CustomerRedemptionsQuery = z.infer<typeof customerRedemptionsQuerySchema>;
export type RedemptionResponse = z.infer<typeof redemptionResponseSchema>;
export type CustomerRedemptionsListResponse = z.infer<typeof customerRedemptionsListResponseSchema>;
export type CashierRedemptionCodeRequest = z.infer<typeof cashierRedemptionCodeRequestSchema>;
export type CashierPendingRedemptionItem = z.infer<typeof cashierPendingRedemptionItemSchema>;
export type CashierPendingRedemptionsResponse = z.infer<
  typeof cashierPendingRedemptionsResponseSchema
>;
export type CashierRedemptionPreviewResponse = z.infer<
  typeof cashierRedemptionPreviewResponseSchema
>;
export type CashierRedemptionDeliverResponse = z.infer<
  typeof cashierRedemptionDeliverResponseSchema
>;
