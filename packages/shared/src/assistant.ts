import { z } from 'zod';
import {
  merchantLocationSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantSlugSchema,
  merchantTypeSchema,
} from './merchants.ts';

export const assistantQueryRequestSchema = z.strictObject({
  question: z
    .string()
    .trim()
    .min(2)
    .max(500)
    .refine((value) => !value.includes('\0')),
  location: merchantLocationSchema.optional(),
});

export type AssistantQueryRequest = z.infer<typeof assistantQueryRequestSchema>;

const assistantScoreSchema = z.number().min(0).max(5);
const assistantReviewCitationSchema = z.strictObject({
  reviewId: z.uuid(),
  title: z.string().nullable(),
  excerpt: z.string().min(1).max(300),
  overall: z.int().min(1).max(5),
});

const assistantMenuItemCardSchema = z.strictObject({
  menuItemId: z.uuid(),
  categoryName: z.string().optional(),
  name: z.string().min(1),
  description: z.string().nullable(),
  priceCents: z.int().nonnegative(),
  averageScore: assistantScoreSchema.nullable(),
  reviewCount: z.int().nonnegative(),
  adjustedScore: assistantScoreSchema,
});

// Motivos de una recomendación (#277): una lista cerrada. El modelo elige cuáles importan, pero el
// servidor solo los muestra si hay un dato verificado detrás; la web arma el texto (RN-30).
export const ASSISTANT_HIGHLIGHTS = [
  'price',
  'score',
  'reviews',
  'open_now',
  'distance',
  'match',
] as const;
export const assistantHighlightSchema = z.enum(ASSISTANT_HIGHLIGHTS);

export const assistantRecommendationCardSchema = z.strictObject({
  merchantId: z.uuid(),
  slug: merchantSlugSchema,
  name: z.string().min(1),
  href: z.string().regex(/^\/comercios\/[a-z0-9-]+$/),
  typeSlug: merchantTypeSchema.optional(),
  averageScore: assistantScoreSchema.nullable().optional(),
  reviewCount: z.int().nonnegative().optional(),
  adjustedScore: assistantScoreSchema.optional(),
  isNew: z.boolean().optional(),
  openNow: z.boolean().optional(),
  distanceMeters: z.int().nonnegative().optional(),
  menuItem: assistantMenuItemCardSchema.optional(),
  reviews: z.array(assistantReviewCitationSchema).max(3),
  highlights: z.array(assistantHighlightSchema).max(4).optional(),
});

// Criterios con los que se buscó (#277): los filtros del plan que el servidor aplicó. Solo valores
// cerrados o numéricos; `query` y `category` no viajan porque las escribió el modelo (RN-30).
export const assistantSearchCriteriaSchema = z.strictObject({
  kind: z.enum(['dish', 'merchant', 'reviews', 'merchant_info']),
  maxPriceCents: z.int().nonnegative().optional(),
  minPriceCents: z.int().nonnegative().optional(),
  priceRanges: z.array(z.int().min(1).max(4)).min(1).max(4).optional(),
  minScore: z.number().min(1).max(5).optional(),
  type: merchantTypeSchema.optional(),
  services: z.array(merchantServiceSchema).min(1).max(6).optional(),
  paymentMethods: z.array(merchantPaymentMethodSchema).min(1).max(4).optional(),
  openNow: z.boolean().optional(),
  at: z
    .strictObject({
      day: z.union([z.literal('today'), z.literal('tomorrow'), z.int().min(0).max(6)]),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    })
    .optional(),
  near: z.boolean().optional(),
  sort: z.enum(['price_asc', 'price_desc', 'score', 'distance']).optional(),
});

const assistantStreamErrorSchema = z.strictObject({
  code: z.enum([
    'assistant_provider_rate_limited',
    'assistant_shutting_down',
    'assistant_unavailable',
    'assistant_timeout',
    'assistant_invalid_response',
    'assistant_tool_unavailable',
    'internal_error',
  ]),
  message: z.string().min(1).max(240),
  status: z.union([z.literal(500), z.literal(502), z.literal(503), z.literal(504)]),
  retryAfterSeconds: z.int().positive().optional(),
});

export const assistantToolNameSchema = z.enum([
  'search_menu_items',
  'search_merchants',
  'search_reviews',
  'get_merchant',
]);

export type AssistantToolName = z.infer<typeof assistantToolNameSchema>;

export const assistantStreamEventSchema = z.discriminatedUnion('event', [
  z.strictObject({
    id: z.uuid(),
    event: z.literal('status'),
    data: z
      .strictObject({
        phase: z.enum(['searching', 'generating', 'validating']),
        // Nombre de la herramienta que el servidor ejecuta de verdad; nunca texto del modelo (RN-30).
        tool: assistantToolNameSchema.optional(),
      })
      .refine((data) => data.tool === undefined || data.phase === 'searching', {
        message: 'tool solo se informa mientras se busca',
        path: ['tool'],
      }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('reply'),
    data: z.strictObject({
      message: z.string().min(1).max(240),
      recommendations: z.array(assistantRecommendationCardSchema).min(1).max(3),
      criteria: assistantSearchCriteriaSchema.optional(),
    }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('abstention'),
    data: z.strictObject({
      message: z.literal('No encontré eso en Cartio'),
    }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('error'),
    data: assistantStreamErrorSchema,
  }),
]);

export type AssistantHighlight = z.infer<typeof assistantHighlightSchema>;
export type AssistantSearchCriteria = z.infer<typeof assistantSearchCriteriaSchema>;
export type AssistantRecommendationCard = z.infer<typeof assistantRecommendationCardSchema>;
export type AssistantStreamEvent = z.infer<typeof assistantStreamEventSchema>;
