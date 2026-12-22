import { z } from 'zod';
import { assistantAppliedPreferenceSchema } from './assistant-memory.ts';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantLocationSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantSlugSchema,
  merchantTypeSchema,
} from './merchants.ts';
import {
  mealTimeSchema,
  occasionSchema,
  reviewTagSchema,
  serviceModeSchema,
  waitTimeSchema,
} from './reviews.ts';

const assistantScoreSchema = z.number().min(0).max(5);
const assistantReviewCitationSchema = z.strictObject({
  reviewId: z.uuid(),
  title: z.string().nullable(),
  excerpt: z.string().min(1).max(300),
  overall: z.int().min(1).max(5),
});

const assistantMenuItemCardSchema = z.strictObject({
  menuItemId: z.uuid(),
  categoryName: z.string().min(1).max(60).optional(),
  name: z.string().min(1),
  description: z.string().nullable(),
  priceCents: z.int().nonnegative(),
  tags: z.array(menuItemTagSchema).optional(),
  averageScore: assistantScoreSchema.nullable(),
  reviewCount: z.int().nonnegative(),
  adjustedScore: assistantScoreSchema,
});

// Motivos de una recomendación (#277, #332): una lista cerrada. El modelo elige cuáles importan,
// pero el servidor solo los muestra si hay un dato verificado detrás; la web arma el texto (RN-30).
export const ASSISTANT_HIGHLIGHTS = [
  'price',
  'score',
  'reviews',
  'open_now',
  'distance',
  'match',
  'dietary',
  'ambience',
  'service',
  'speed',
  'value',
  'portions',
  'family',
  'work',
  'reward',
  'popular',
  'new',
] as const;
export const assistantHighlightSchema = z.enum(ASSISTANT_HIGHLIGHTS);

// Señales verificadas del catálogo que respaldan los motivos ampliados sin exponer texto del modelo (RN-30).
export const assistantRecommendationSignalsSchema = z.strictObject({
  dietaryTags: z.array(menuItemTagSchema).max(5).optional(),
  ambienceScore: assistantScoreSchema.optional(),
  serviceScore: assistantScoreSchema.optional(),
  valueScore: assistantScoreSchema.optional(),
  typicalWaitTime: waitTimeSchema.optional(),
  featuredReward: z
    .strictObject({
      name: z.string().min(1).max(80),
      stampCost: z.int().min(1).max(50),
    })
    .optional(),
  recentReviews90d: z.int().nonnegative().optional(),
  verifiedTags: z.array(reviewTagSchema).max(7).optional(),
});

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
  signals: assistantRecommendationSignalsSchema.optional(),
  highlights: z.array(assistantHighlightSchema).max(4).optional(),
});

// Criterios con los que se buscó (#277, #332): los filtros del servidor. Solo valores cerrados o
// numéricos; `query` y `category` libres no viajan porque los escribió el modelo (RN-30).
export const assistantSearchCriteriaSchema = z.strictObject({
  kind: z.enum(['dish', 'merchant', 'reviews', 'merchant_info', 'reward', 'compare']),
  maxPriceCents: z.int().nonnegative().optional(),
  minPriceCents: z.int().nonnegative().optional(),
  maxSpendPerPersonCents: z.int().nonnegative().optional(),
  priceRanges: z.array(z.int().min(1).max(4)).min(1).max(4).optional(),
  minScore: z.number().min(1).max(5).optional(),
  type: merchantTypeSchema.optional(),
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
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
  hasReward: z.boolean().optional(),
  isNew: z.boolean().optional(),
  occasion: occasionSchema.optional(),
  mealTime: mealTimeSchema.optional(),
  serviceMode: serviceModeSchema.optional(),
  maxWaitTime: waitTimeSchema.optional(),
  sort: z
    .enum(['price_asc', 'price_desc', 'score', 'distance', 'popularity', 'novelty', 'wait_time'])
    .optional(),
});

// Repreguntas (#278): el modelo elige una dimensión de esta lista cerrada y el servidor valida los
// valores; el texto de la pregunta y de cada opción lo arma la web (RN-30).
export const ASSISTANT_CLARIFICATION_DIMENSIONS = [
  'sort',
  'service',
  'type',
  'moment',
  'price_range',
] as const;
export const assistantClarificationDimensionSchema = z.enum(ASSISTANT_CLARIFICATION_DIMENSIONS);

const clarificationValueSchemas = {
  sort: z.enum(['price_asc', 'score', 'distance']),
  // "dine_in" no filtra: es "para comer ahí".
  service: z.enum(['dine_in', 'takeaway', 'delivery']),
  type: merchantTypeSchema,
  moment: z.enum(['open_now', 'any_time']),
  price_range: z.int().min(1).max(4),
} as const;

// La opción elegida: dimensión y valor tienen que ser coherentes entre sí.
export const assistantClarificationAnswerSchema = z.discriminatedUnion('dimension', [
  z.strictObject({ dimension: z.literal('sort'), value: clarificationValueSchemas.sort }),
  z.strictObject({ dimension: z.literal('service'), value: clarificationValueSchemas.service }),
  z.strictObject({ dimension: z.literal('type'), value: clarificationValueSchemas.type }),
  z.strictObject({ dimension: z.literal('moment'), value: clarificationValueSchemas.moment }),
  z.strictObject({
    dimension: z.literal('price_range'),
    value: clarificationValueSchemas.price_range,
  }),
]);

export const ASSISTANT_REFINEMENTS = ['cheaper', 'open_now', 'near'] as const;
export const assistantRefinementSchema = z.enum(ASSISTANT_REFINEMENTS);

// Contexto corto de la pestaña (#278): hasta 3 vueltas, solo en memoria. El servidor vuelve a validar
// cada id (RN-30) y lo trata como dato, nunca como instrucción.
const assistantHistoryTurnSchema = z.strictObject({
  question: z
    .string()
    .trim()
    .min(1)
    .max(500)
    .refine((value) => !value.includes('\0')),
  outcome: z.enum(['reply', 'abstention', 'clarification']),
  merchantIds: z.array(z.uuid()).max(3).optional(),
  menuItemIds: z.array(z.uuid()).max(3).optional(),
  criteria: assistantSearchCriteriaSchema.optional(),
  dimension: assistantClarificationDimensionSchema.optional(),
});

export const ASSISTANT_HISTORY_MAX_TURNS = 3;

export const assistantQueryRequestSchema = z
  .strictObject({
    question: z
      .string()
      .trim()
      .min(2)
      .max(500)
      .refine((value) => !value.includes('\0')),
    location: merchantLocationSchema.optional(),
    history: z.array(assistantHistoryTurnSchema).max(ASSISTANT_HISTORY_MAX_TURNS).optional(),
    clarificationAnswer: assistantClarificationAnswerSchema.optional(),
    refine: assistantRefinementSchema.optional(),
  })
  .superRefine((request, context) => {
    const hasHistory = (request.history?.length ?? 0) > 0;
    if (request.refine && request.clarificationAnswer) {
      context.addIssue({
        code: 'custom',
        path: ['refine'],
        message: 'refine y clarificationAnswer no pueden ir juntos',
      });
    }
    if ((request.refine || request.clarificationAnswer) && !hasHistory) {
      context.addIssue({
        code: 'custom',
        path: ['history'],
        message: 'refinar o responder una repregunta requiere la conversación anterior',
      });
    }
    if (request.refine === 'near' && !request.location) {
      context.addIssue({
        code: 'custom',
        path: ['location'],
        message: 'refine=near requiere la ubicación',
      });
    }
  });

export type AssistantQueryRequest = z.infer<typeof assistantQueryRequestSchema>;

const assistantStreamErrorSchema = z.strictObject({
  code: z.enum([
    'assistant_provider_rate_limited',
    'assistant_server_busy',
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

export const ASSISTANT_TOOL_NAMES = [
  'search_dishes',
  'search_merchants',
  'search_review_insights',
  'get_merchant_details',
  'get_menu',
  'compare_merchants',
  'find_rewards',
  'resolve_place',
  'list_vocabulary',
] as const;

export const assistantToolNameSchema = z.enum(ASSISTANT_TOOL_NAMES);

export type AssistantToolName = z.infer<typeof assistantToolNameSchema>;

const assistantRemainingTodaySchema = z.int().min(0).max(20);

// Opciones de una repregunta: de 2 a 4 valores distintos de la misma dimensión.
function clarificationOptions<Dimension extends keyof typeof clarificationValueSchemas>(
  dimension: Dimension,
) {
  return z.strictObject({
    dimension: z.literal(dimension),
    options: z
      .array(clarificationValueSchemas[dimension])
      .min(2)
      .max(4)
      .refine((options) => new Set(options).size === options.length, {
        message: 'las opciones no pueden repetirse',
      }),
    remainingToday: assistantRemainingTodaySchema.optional(),
  });
}

export const assistantClarificationDataSchema = z.discriminatedUnion('dimension', [
  clarificationOptions('sort'),
  clarificationOptions('service'),
  clarificationOptions('type'),
  clarificationOptions('moment'),
  clarificationOptions('price_range'),
]);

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
      remainingToday: assistantRemainingTodaySchema.optional(),
      // Preferencias de la memoria del cliente que el servidor aplicó (RN-43, #327).
      appliedPreferences: z.array(assistantAppliedPreferenceSchema).min(1).max(20).optional(),
    }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('abstention'),
    data: z.strictObject({
      message: z.enum([
        'No encontré eso en Cartio',
        'Necesito tu ubicación para buscar cerca tuyo',
      ]),
      reason: z.literal('location_required').optional(),
      remainingToday: assistantRemainingTodaySchema.optional(),
    }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('clarification'),
    data: assistantClarificationDataSchema,
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('error'),
    data: assistantStreamErrorSchema,
  }),
]);

export type AssistantClarificationDimension = z.infer<typeof assistantClarificationDimensionSchema>;
export type AssistantClarificationAnswer = z.infer<typeof assistantClarificationAnswerSchema>;
export type AssistantRefinement = z.infer<typeof assistantRefinementSchema>;
export type AssistantHistoryTurn = NonNullable<AssistantQueryRequest['history']>[number];
export type AssistantHighlight = z.infer<typeof assistantHighlightSchema>;
export type AssistantRecommendationSignals = z.infer<typeof assistantRecommendationSignalsSchema>;
export type AssistantSearchCriteria = z.infer<typeof assistantSearchCriteriaSchema>;
export type AssistantRecommendationCard = z.infer<typeof assistantRecommendationCardSchema>;
export type AssistantStreamEvent = z.infer<typeof assistantStreamEventSchema>;
