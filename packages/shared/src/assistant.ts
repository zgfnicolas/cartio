import { z } from 'zod';
import { placeSlugSchema } from './agent-catalog.ts';
import {
  assistantAppliedFactSchema,
  assistantAppliedPreferenceSchema,
} from './assistant-memory.ts';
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
  // Progreso del cartón del propio cliente (#334, RN-06): lo arma el servidor desde `my_stamps`.
  stampProgress: z
    .strictObject({
      balance: z.int().min(0).max(10_000),
      rewardName: z.string().min(1).max(80),
      stampsNeeded: z.int().min(0).max(50),
      expiringSoon: z.int().min(0).max(10_000),
    })
    .optional(),
  recentReviews90d: z.int().nonnegative().optional(),
  verifiedTags: z.array(reviewTagSchema).max(7).optional(),
  // Próxima apertura de un comercio cerrado, en hora de negocio (RN-40). La calcula el servidor (#333).
  opensAt: z
    .strictObject({
      day: z.enum(['today', 'tomorrow']),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
    })
    .optional(),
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
  // Exclusiones y lugar (#333): "sin picante", "que no sea comida rápida", "en la Costanera".
  excludeDietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  excludeTypes: z.array(merchantTypeSchema).min(1).max(5).optional(),
  place: z.strictObject({ slug: placeSlugSchema, name: z.string().min(1).max(80) }).optional(),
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

// Repreguntas (#278, #333): el modelo elige una dimensión de la lista que puede emitir y el servidor
// valida los valores. Las dimensiones `entity`, `price_amount` y `place` las arma solo el servidor,
// con datos del catálogo. El texto de cada opción lo arma la web o sale de la base (RN-30).
export const ASSISTANT_MODEL_CLARIFICATION_DIMENSIONS = [
  'sort',
  'service',
  'type',
  'moment',
  'price_range',
] as const;
export const ASSISTANT_CLARIFICATION_DIMENSIONS = [
  ...ASSISTANT_MODEL_CLARIFICATION_DIMENSIONS,
  'entity',
  'price_amount',
  'place',
] as const;
export const assistantModelClarificationDimensionSchema = z.enum(
  ASSISTANT_MODEL_CLARIFICATION_DIMENSIONS,
);
export const assistantClarificationDimensionSchema = z.enum(ASSISTANT_CLARIFICATION_DIMENSIONS);

// Rango de un monto dudoso: el mismo que usa la comprensión para detectar "10" frente a "10.000" (#331).
const CLARIFICATION_MAX_AMOUNT_CENTS = 100_000_000;

const clarificationValueSchemas = {
  sort: z.enum(['price_asc', 'score', 'distance']),
  // "dine_in" no filtra: es "para comer ahí".
  service: z.enum(['dine_in', 'takeaway', 'delivery']),
  type: merchantTypeSchema,
  moment: z.enum(['open_now', 'any_time']),
  price_range: z.int().min(1).max(4),
  entity: z.uuid(),
  price_amount: z.int().min(1).max(CLARIFICATION_MAX_AMOUNT_CENTS),
  place: placeSlugSchema,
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
  z.strictObject({ dimension: z.literal('entity'), value: clarificationValueSchemas.entity }),
  z.strictObject({
    dimension: z.literal('price_amount'),
    value: clarificationValueSchemas.price_amount,
  }),
  z.strictObject({ dimension: z.literal('place'), value: clarificationValueSchemas.place }),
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

// Restricciones que el servidor sacó para encontrar algo (#333): una lista cerrada. La web arma el
// texto; el servidor nunca presenta lo relajado como si cumpliera lo pedido (RN-30).
export const ASSISTANT_RELAXED_CONSTRAINTS = [
  'open_now',
  'price',
  'distance',
  'place',
  'score',
  'services',
  'payment_methods',
  'type',
  'category',
  'wait_time',
  'aspect_score',
  'occasion',
  'meal_time',
  'service_mode',
  'reward',
  'new',
] as const;
export const assistantRelaxedConstraintSchema = z.enum(ASSISTANT_RELAXED_CONSTRAINTS);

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
  // Datos del propio cliente (#334): el id sale de la sesión del servidor, nunca de un argumento.
  'my_favorites',
  'my_stamps',
] as const;

export const assistantToolNameSchema = z.enum(ASSISTANT_TOOL_NAMES);

export type AssistantToolName = z.infer<typeof assistantToolNameSchema>;

const assistantRemainingTodaySchema = z.int().min(0).max(20);

// Repregunta libre (#333): la escribe el modelo, el servidor la valida (largo, sin enlaces ni datos
// personales, RN-42) y, si no pasa, el evento sale sin ella y la web usa la pregunta cerrada.
export const ASSISTANT_CLARIFICATION_QUESTION_MAX = 160;
const clarificationQuestionSchema = z
  .string()
  .trim()
  .min(1)
  .max(ASSISTANT_CLARIFICATION_QUESTION_MAX)
  .optional();

// Opciones de una repregunta: de 2 a 4 valores distintos de la misma dimensión.
function clarificationOptions<Dimension extends keyof typeof clarificationValueSchemas>(
  dimension: Dimension,
) {
  return z.strictObject({
    dimension: z.literal(dimension),
    question: clarificationQuestionSchema,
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

// Opciones con nombre que sale de la base (candidatos y lugares): el valor se vuelve a validar al responder.
function labeledClarificationOptions<Dimension extends 'entity' | 'place'>(
  dimension: Dimension,
  valueSchema: z.ZodType<string>,
) {
  const optionSchema = z.strictObject({
    value: valueSchema,
    label: z.string().trim().min(1).max(80),
  });
  return z.strictObject({
    dimension: z.literal(dimension),
    question: clarificationQuestionSchema,
    options: z
      .array(optionSchema)
      .min(2)
      .max(4)
      .refine((options) => new Set(options.map((option) => option.value)).size === options.length, {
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
  labeledClarificationOptions('entity', clarificationValueSchemas.entity),
  labeledClarificationOptions('place', clarificationValueSchemas.place),
  z.strictObject({
    dimension: z.literal('price_amount'),
    // Qué monto es dudoso, para que el servidor sepa dónde aplicar el elegido.
    field: z.enum(['maxPriceCents', 'minPriceCents', 'maxSpendPerPersonCents']),
    question: clarificationQuestionSchema,
    options: z
      .array(clarificationValueSchemas.price_amount)
      .min(2)
      .max(4)
      .refine((options) => new Set(options).size === options.length, {
        message: 'las opciones no pueden repetirse',
      }),
    remainingToday: assistantRemainingTodaySchema.optional(),
  }),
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
      relaxed: z.array(assistantRelaxedConstraintSchema).min(1).max(3).optional(),
      remainingToday: assistantRemainingTodaySchema.optional(),
      // Preferencias de la memoria del cliente que el servidor aplicó (RN-43, #327).
      appliedPreferences: z.array(assistantAppliedPreferenceSchema).min(1).max(20).optional(),
      // Datos libres que se tuvieron en cuenta (RN-43, #328).
      appliedFacts: z.array(assistantAppliedFactSchema).min(1).max(5).optional(),
    }),
  }),
  z.strictObject({
    id: z.uuid(),
    event: z.literal('abstention'),
    data: z.strictObject({
      message: z.enum([
        'No encontré eso en Cartio',
        'Necesito tu ubicación para buscar cerca tuyo',
        // Datos del propio cliente (#334): no tiene favoritos ni sellos para buscar "entre los suyos".
        'Todavía no tenés comercios favoritos ni sellos en Cartio',
      ]),
      reason: z.enum(['location_required', 'no_personal_data']).optional(),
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

export type AssistantRelaxedConstraint = z.infer<typeof assistantRelaxedConstraintSchema>;
export type AssistantClarificationDimension = z.infer<typeof assistantClarificationDimensionSchema>;
export type AssistantClarificationAnswer = z.infer<typeof assistantClarificationAnswerSchema>;
export type AssistantRefinement = z.infer<typeof assistantRefinementSchema>;
export type AssistantHistoryTurn = NonNullable<AssistantQueryRequest['history']>[number];
export type AssistantHighlight = z.infer<typeof assistantHighlightSchema>;
export type AssistantRecommendationSignals = z.infer<typeof assistantRecommendationSignalsSchema>;
export type AssistantSearchCriteria = z.infer<typeof assistantSearchCriteriaSchema>;
export type AssistantRecommendationCard = z.infer<typeof assistantRecommendationCardSchema>;
export type AssistantStreamEvent = z.infer<typeof assistantStreamEventSchema>;
