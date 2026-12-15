import { z } from 'zod';

// RN-16: denuncias y moderación de reseñas. Una denuncia por persona y reseña, con un motivo.

export const reviewFlagReasonSchema = z
  .string()
  .trim()
  .refine((value) => {
    const length = [...value].length;
    return length >= 5 && length <= 500 && !value.includes('\0');
  }, 'Contanos el motivo en 5 a 500 caracteres');

export const createReviewFlagRequestSchema = z.strictObject({
  reason: reviewFlagReasonSchema,
});

export const reviewFlagStatusSchema = z.enum(['open', 'accepted', 'rejected']);

export const reviewFlagResponseSchema = z.strictObject({
  id: z.uuid(),
  reviewId: z.uuid(),
  reason: z.string(),
  status: reviewFlagStatusSchema,
  createdAt: z.iso.datetime(),
});

export const reviewFlagItemParamsSchema = z.strictObject({ flagId: z.uuid() });

export const hideReviewRequestSchema = z.strictObject({
  reason: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value.includes('\0'))
    .optional(),
});

// Cola de moderación del admin: denuncias abiertas con la reseña embebida, de la más vieja a la más nueva.
export const adminReviewFlagListQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminFlaggedReviewSchema = z.strictObject({
  id: z.uuid(),
  merchantId: z.uuid(),
  merchantName: z.string(),
  authorName: z.string(),
  overall: z.number().int().min(1).max(5),
  title: z.string().nullable(),
  body: z.string(),
  status: z.enum(['published', 'hidden']),
  createdAt: z.iso.datetime(),
});

export const adminReviewFlagSchema = z.strictObject({
  id: z.uuid(),
  reason: z.string(),
  createdAt: z.iso.datetime(),
  review: adminFlaggedReviewSchema,
});

export const adminReviewFlagListResponseSchema = z.strictObject({
  items: z.array(adminReviewFlagSchema),
  nextCursor: z.string().nullable(),
});

export const acceptReviewFlagResponseSchema = z.strictObject({
  resolvedCount: z.int().nonnegative(),
  hidden: z.boolean(),
});

export const rejectReviewFlagResponseSchema = z.strictObject({
  resolvedCount: z.int().nonnegative(),
});

export const adminModerationQuerySchema = adminReviewFlagListQuerySchema.extend({
  view: z.enum(['open', 'hidden']),
});

export const adminModerationResponseSchema = z.strictObject({
  items: z.array(
    adminFlaggedReviewSchema.extend({
      body: z.string().nullable(),
      deleted: z.boolean(),
      hiddenByFlag: z.boolean(),
      hiddenAt: z.iso.datetime().nullable(),
      hiddenReason: z.string().nullable(),
      visitVoided: z.boolean(),
      voidReason: z.string().nullable(),
      flags: z.array(
        z.strictObject({
          id: z.uuid(),
          reason: z.string(),
          reporterName: z.string(),
          reporterIsOwner: z.boolean(),
          reporterVoidedVisit: z.boolean(),
        }),
      ),
    }),
  ),
  nextCursor: z.string().nullable(),
  counts: z.strictObject({ open: z.int().nonnegative(), hidden: z.int().nonnegative() }),
});

export type AdminModerationQuery = z.infer<typeof adminModerationQuerySchema>;
export type AdminModerationItem = z.infer<typeof adminModerationResponseSchema>['items'][number];

export type CreateReviewFlagRequest = z.infer<typeof createReviewFlagRequestSchema>;
export type ReviewFlagResponse = z.infer<typeof reviewFlagResponseSchema>;
export type HideReviewRequest = z.infer<typeof hideReviewRequestSchema>;
export type AdminReviewFlagListQuery = z.infer<typeof adminReviewFlagListQuerySchema>;
export type AdminReviewFlagListResponse = z.infer<typeof adminReviewFlagListResponseSchema>;
