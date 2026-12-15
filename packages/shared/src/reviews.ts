import { z } from 'zod';

export const reviewStatusSchema = z.enum(['published', 'hidden']);
export const mealTimeSchema = z.enum([
  'breakfast',
  'lunch',
  'afternoon_snack',
  'dinner',
  'late_night',
]);
export const serviceModeSchema = z.enum(['dine_in', 'takeaway', 'delivery']);
export const occasionSchema = z.enum(['solo', 'couple', 'family', 'friends', 'work']);
export const waitTimeSchema = z.enum(['under_10', 'from_10_to_20', 'from_20_to_40', 'over_40']);
export const reviewTagSchema = z.enum([
  'friendly_staff',
  'fast',
  'generous_portions',
  'good_value',
  'nice_ambience',
  'family_friendly',
  'work_friendly',
]);

const scoreSchema = z.int().min(1).max(5);

const unicodeTextSchema = (minLength: number, maxLength: number, message: string) =>
  z
    .string()
    .trim()
    .refine((value) => {
      const length = [...value].length;
      return !value.includes('\0') && length >= minLength && length <= maxLength;
    }, message)
    .meta({ minLength, maxLength });

const reviewBodySchema = unicodeTextSchema(80, 2000, 'Escribí entre 80 y 2000 caracteres');
const reviewTitleSchema = unicodeTextSchema(1, 80, 'Usá hasta 80 caracteres para el título');
const reviewMenuItemCustomNameSchema = unicodeTextSchema(
  2,
  80,
  'Usá entre 2 y 80 caracteres para el producto',
);
const reviewMenuItemCommentSchema = unicodeTextSchema(
  1,
  280,
  'Usá hasta 280 caracteres para el comentario',
);
const reviewMenuItemTagSchema = unicodeTextSchema(
  1,
  30,
  'Usá hasta 30 caracteres para cada etiqueta',
);

export const createReviewMenuItemSchema = z
  .strictObject({
    menuItemId: z.uuid().nullable().optional(),
    customName: reviewMenuItemCustomNameSchema.nullable().optional(),
    score: scoreSchema,
    recommends: z.boolean(),
    comment: reviewMenuItemCommentSchema.nullable().optional(),
    tags: z
      .array(reviewMenuItemTagSchema)
      .max(10)
      .refine((tags) => new Set(tags).size === tags.length, 'No repitas etiquetas en un producto')
      .optional()
      .default([]),
  })
  .refine(
    ({ menuItemId, customName }) =>
      (menuItemId !== undefined && menuItemId !== null) !==
      (customName !== undefined && customName !== null),
    'Indicá un producto del menú o un nombre personalizado, pero no ambos',
  );

function hasUniqueMenuItemIds(
  items: readonly z.infer<typeof createReviewMenuItemSchema>[],
): boolean {
  const seen = new Set<string>();
  for (const item of items) {
    if (!item.menuItemId) continue;
    const normalized = item.menuItemId.toLowerCase();
    if (seen.has(normalized)) return false;
    seen.add(normalized);
  }
  return true;
}

const reviewItemsSchema = z
  .array(createReviewMenuItemSchema)
  .min(1, 'Agregá al menos un producto reseñado')
  .max(20)
  .refine(hasUniqueMenuItemIds, 'No podés reseñar el mismo producto dos veces');
const reviewTagsSchema = z
  .array(reviewTagSchema)
  .max(7)
  .refine((tags) => new Set(tags).size === tags.length, 'No repitas etiquetas');

// Todo lo que se puede reseñar de una visita; el alta y la edición comparten las validaciones.
const reviewContentFields = {
  overall: scoreSchema,
  body: reviewBodySchema,
  items: reviewItemsSchema,
  food: scoreSchema.nullable().optional(),
  service: scoreSchema.nullable().optional(),
  ambience: scoreSchema.nullable().optional(),
  cleanliness: scoreSchema.nullable().optional(),
  valueForMoney: scoreSchema.nullable().optional(),
  mealTime: mealTimeSchema.nullable().optional(),
  serviceMode: serviceModeSchema.nullable().optional(),
  occasion: occasionSchema.nullable().optional(),
  spendPerPersonCents: z.int().min(0).max(2_147_483_647).nullable().optional(),
  waitTime: waitTimeSchema.nullable().optional(),
  title: reviewTitleSchema.nullable().optional(),
  wouldReturn: z.boolean().nullable().optional(),
};

// Alta de reseña verificada sobre una visita (HU-10, RN-10).
export const createReviewRequestSchema = z.strictObject({
  visitId: z.uuid(),
  ...reviewContentFields,
  tags: reviewTagsSchema.optional().default([]),
});

export const reviewParamsSchema = z.strictObject({ reviewId: z.uuid() });

// RN-13: el autor cambia todo menos la visita. Edición parcial: null borra un campo opcional y
// items, si viene, reemplaza la lista completa de productos reseñados.
export const updateReviewRequestSchema = z
  .strictObject({ ...reviewContentFields, tags: reviewTagsSchema })
  .partial()
  .refine((input) => Object.keys(input).length > 0, 'Indicá al menos un dato para cambiar');

export const reviewMenuItemResponseSchema = z
  .strictObject({
    id: z.uuid(),
    menuItemId: z.uuid().nullable(),
    customName: z.string().nullable(),
    score: scoreSchema,
    tags: z.array(z.string()),
    comment: z.string().nullable(),
    recommends: z.boolean(),
  })
  .refine(
    ({ menuItemId, customName }) => (menuItemId === null) !== (customName === null),
    'El producto reseñado tiene que referenciar el menú o un nombre personalizado',
  );

export const reviewResponseSchema = z.strictObject({
  id: z.uuid(),
  visitId: z.uuid(),
  merchantId: z.uuid(),
  overall: scoreSchema,
  food: scoreSchema.nullable(),
  service: scoreSchema.nullable(),
  ambience: scoreSchema.nullable(),
  cleanliness: scoreSchema.nullable(),
  valueForMoney: scoreSchema.nullable(),
  mealTime: mealTimeSchema.nullable(),
  serviceMode: serviceModeSchema.nullable(),
  occasion: occasionSchema.nullable(),
  spendPerPersonCents: z.int().nonnegative().nullable(),
  waitTime: waitTimeSchema.nullable(),
  tags: z.array(reviewTagSchema),
  title: z.string().nullable(),
  body: z.string(),
  wouldReturn: z.boolean().nullable(),
  status: reviewStatusSchema,
  items: z.array(reviewMenuItemResponseSchema).min(1),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
});

export const publicReviewPhotoSchema = z.strictObject({
  id: z.uuid(),
  url: z.url(),
  sortOrder: z.int().min(0).max(2),
});

// RN-17: fotos de la reseña propia. La subida y el confirm reutilizan los esquemas del avatar.
export const reviewPhotoParamsSchema = z.strictObject({ reviewId: z.uuid() });
export const reviewPhotoItemParamsSchema = z.strictObject({
  reviewId: z.uuid(),
  photoId: z.uuid(),
});
export const reviewPhotoResponseSchema = publicReviewPhotoSchema;

export const ownReviewResponseSchema = reviewResponseSchema.extend({
  photos: z.array(publicReviewPhotoSchema).max(3),
});

export const ownReviewListQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const ownReviewListItemSchema = z.strictObject({
  id: z.uuid(),
  merchantId: z.uuid(),
  merchantName: z.string().min(1),
  overall: scoreSchema,
  title: z.string().nullable(),
  body: z.string(),
  status: reviewStatusSchema,
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
  photos: z.array(publicReviewPhotoSchema).max(3),
});

export const ownReviewListResponseSchema = z.strictObject({
  items: z.array(ownReviewListItemSchema),
  nextCursor: z.string().nullable(),
});

export const reviewVisitContextParamsSchema = z.strictObject({ visitId: z.uuid() });
export const reviewVisitContextResponseSchema = z.strictObject({
  visitId: z.uuid(),
  merchantId: z.uuid(),
  merchantName: z.string().min(1),
  businessDate: z.iso.date(),
  daysRemaining: z.int().min(0).max(7),
  menuItems: z.array(z.strictObject({ id: z.uuid(), name: z.string().min(1) })),
});

export const publicReviewReplySchema = z.strictObject({
  body: z.string().min(1),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
});

// RN-18: respuesta pública del dueño (hasta 1000 caracteres, editable y borrable sin plazo).
const reviewReplyBodySchema = unicodeTextSchema(1, 1000, 'Escribí entre 1 y 1000 caracteres');

export const reviewReplyRequestSchema = z.strictObject({
  body: reviewReplyBodySchema,
});

export const reviewReplyResponseSchema = z.strictObject({
  reviewId: z.uuid(),
  body: z.string().min(1),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
});

export const publicReviewMenuItemSchema = z.strictObject({
  id: z.uuid(),
  menuItemId: z.uuid().nullable(),
  name: z.string().min(1),
  score: scoreSchema,
  tags: z.array(z.string()),
  comment: z.string().nullable(),
  recommends: z.boolean(),
});

// Reseña publicada visible para cualquier visitante (HU-04, RN-10, RN-23). Sin datos privados del autor.
export const publicReviewSchema = z.strictObject({
  id: z.uuid(),
  merchantId: z.uuid(),
  authorName: z.string().min(1),
  overall: scoreSchema,
  food: scoreSchema.nullable(),
  service: scoreSchema.nullable(),
  ambience: scoreSchema.nullable(),
  cleanliness: scoreSchema.nullable(),
  valueForMoney: scoreSchema.nullable(),
  mealTime: mealTimeSchema.nullable(),
  serviceMode: serviceModeSchema.nullable(),
  occasion: occasionSchema.nullable(),
  spendPerPersonCents: z.int().nonnegative().nullable(),
  waitTime: waitTimeSchema.nullable(),
  tags: z.array(reviewTagSchema),
  title: z.string().nullable(),
  body: z.string(),
  wouldReturn: z.boolean().nullable(),
  items: z.array(publicReviewMenuItemSchema).min(1),
  photos: z.array(publicReviewPhotoSchema).max(3),
  reply: publicReviewReplySchema.nullable(),
  createdAt: z.iso.datetime(),
  editedAt: z.iso.datetime().nullable(),
});

export const publicReviewListQuerySchema = z.strictObject({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const publicReviewListResponseSchema = z.strictObject({
  items: z.array(publicReviewSchema),
  nextCursor: z.string().nullable(),
});

export const managedReviewListQuerySchema = publicReviewListQuerySchema.extend({
  filter: z.enum(['all', 'unanswered']).default('unanswered'),
});

export const managedReviewListResponseSchema = publicReviewListResponseSchema.extend({
  counts: z.strictObject({
    all: z.int().nonnegative(),
    unanswered: z.int().nonnegative(),
  }),
});

export type ManagedReviewListQuery = z.infer<typeof managedReviewListQuerySchema>;

export type ReviewStatus = z.infer<typeof reviewStatusSchema>;
export type MealTime = z.infer<typeof mealTimeSchema>;
export type ServiceMode = z.infer<typeof serviceModeSchema>;
export type Occasion = z.infer<typeof occasionSchema>;
export type WaitTime = z.infer<typeof waitTimeSchema>;
export type ReviewTag = z.infer<typeof reviewTagSchema>;
export type CreateReviewMenuItem = z.infer<typeof createReviewMenuItemSchema>;
export type CreateReviewRequest = z.infer<typeof createReviewRequestSchema>;
export type UpdateReviewRequest = z.infer<typeof updateReviewRequestSchema>;
export type ReviewMenuItemResponse = z.infer<typeof reviewMenuItemResponseSchema>;
export type ReviewResponse = z.infer<typeof reviewResponseSchema>;
export type PublicReviewPhoto = z.infer<typeof publicReviewPhotoSchema>;
export type ReviewPhotoResponse = z.infer<typeof reviewPhotoResponseSchema>;
export type OwnReviewResponse = z.infer<typeof ownReviewResponseSchema>;
export type OwnReviewListQuery = z.infer<typeof ownReviewListQuerySchema>;
export type OwnReviewListResponse = z.infer<typeof ownReviewListResponseSchema>;
export type ReviewVisitContextResponse = z.infer<typeof reviewVisitContextResponseSchema>;
export type PublicReviewReply = z.infer<typeof publicReviewReplySchema>;
export type ReviewReplyRequest = z.infer<typeof reviewReplyRequestSchema>;
export type ReviewReplyResponse = z.infer<typeof reviewReplyResponseSchema>;
export type PublicReviewMenuItem = z.infer<typeof publicReviewMenuItemSchema>;
export type PublicReview = z.infer<typeof publicReviewSchema>;
export type PublicReviewListQuery = z.infer<typeof publicReviewListQuerySchema>;
export type PublicReviewListResponse = z.infer<typeof publicReviewListResponseSchema>;
