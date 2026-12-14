import { z } from 'zod';

const customerQrTokenSchema = z.string().min(1).max(1024);

export const customerQrResponseSchema = z.strictObject({
  token: customerQrTokenSchema,
  expiresAt: z.iso.datetime(),
});

export const checkoutQrRequestSchema = z.strictObject({ token: customerQrTokenSchema });
export const merchantQrResponseSchema = customerQrResponseSchema.extend({ jti: z.uuid() });
export const merchantQrStatusSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('pending') }),
  z.strictObject({ status: z.literal('expired') }),
  z.strictObject({ status: z.literal('used'), firstName: z.string().min(1) }),
]);
export const merchantQrLocationSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative(),
});
export const merchantQrScanRequestSchema = checkoutQrRequestSchema.extend({
  location: merchantQrLocationSchema,
});
export const checkoutPreviewResponseSchema = z.strictObject({ firstName: z.string().min(1) });
export const checkoutVisitResponseSchema = z.strictObject({
  visitId: z.uuid(),
  stampId: z.uuid(),
  businessDate: z.iso.date(),
  stampExpiresAt: z.iso.datetime(),
});

export const visitIdempotencyKeySchema = z.string().min(8).max(100);
export type CheckoutVisitResponse = z.infer<typeof checkoutVisitResponseSchema>;
export type MerchantQrScanRequest = z.infer<typeof merchantQrScanRequestSchema>;
export type MerchantQrStatus = z.infer<typeof merchantQrStatusSchema>;
