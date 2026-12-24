import { z } from 'zod';
import { placeSlugSchema } from './agent-catalog.ts';
import {
  ASSISTANT_CLARIFICATION_QUESTION_MAX,
  assistantClarificationAnswerSchema,
  assistantModelClarificationDimensionSchema,
} from './assistant.ts';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantPaymentMethodSchema,
  merchantPriceRangeSchema,
  merchantServiceSchema,
  merchantTypeSchema,
} from './merchants.ts';
import { mealTimeSchema, occasionSchema, serviceModeSchema, waitTimeSchema } from './reviews.ts';

export const QUERY_SPEC_TARGETS = [
  'dish',
  'merchant',
  'review_insight',
  'reward',
  'merchant_info',
  'compare',
  'out_of_scope',
] as const;
export const querySpecTargetSchema = z.enum(QUERY_SPEC_TARGETS);
export type QuerySpecTarget = z.infer<typeof querySpecTargetSchema>;

/**
 * Alcance de la búsqueda (#334): `mine` la limita a los comercios del propio cliente (favoritos y
 * donde tiene sellos). El servidor resuelve los ids con la sesión; el modelo nunca los manda.
 */
export const QUERY_SPEC_SCOPES = ['all', 'mine'] as const;
export const querySpecScopeSchema = z.enum(QUERY_SPEC_SCOPES);
export type QuerySpecScope = z.infer<typeof querySpecScopeSchema>;

export const QUERY_SPEC_ENTITY_KINDS = ['merchant', 'dish', 'category', 'place'] as const;
export const querySpecEntityKindSchema = z.enum(QUERY_SPEC_ENTITY_KINDS);
export type QuerySpecEntityKind = z.infer<typeof querySpecEntityKindSchema>;

export const QUERY_SPEC_REVIEW_ASPECTS = [
  'food',
  'service',
  'ambience',
  'cleanliness',
  'valueForMoney',
] as const;
export const querySpecReviewAspectSchema = z.enum(QUERY_SPEC_REVIEW_ASPECTS);
export type QuerySpecReviewAspect = z.infer<typeof querySpecReviewAspectSchema>;

export const QUERY_SPEC_SOFT_PREFERENCES = [
  'cheap',
  'expensive',
  'quiet',
  'fast',
  'good_service',
  'good_ambience',
  'good_food',
  'good_value',
  'generous_portions',
  'family_friendly',
  'work_friendly',
  'popular',
  'new',
  'near',
  'reward',
] as const;
export const querySpecSoftPreferenceSchemaEnum = z.enum(QUERY_SPEC_SOFT_PREFERENCES);
export type QuerySpecSoftPreference = z.infer<typeof querySpecSoftPreferenceSchemaEnum>;

export const QUERY_SPEC_SORT_KEYS = [
  'relevance',
  'price',
  'score',
  'distance',
  'popularity',
  'novelty',
  'wait_time',
  'aspect',
] as const;
export const querySpecSortKeySchema = z.enum(QUERY_SPEC_SORT_KEYS);
export type QuerySpecSortKey = z.infer<typeof querySpecSortKeySchema>;

export const QUERY_SPEC_AMBIGUITY_TYPES = [
  'entity_multiple',
  'entity_weak',
  'vague_request',
  'conflicting_constraints',
  'dubious_price_unit',
  'near_without_location',
  'missing_context',
] as const;
export const querySpecAmbiguityTypeSchema = z.enum(QUERY_SPEC_AMBIGUITY_TYPES);
export type QuerySpecAmbiguityType = z.infer<typeof querySpecAmbiguityTypeSchema>;

const CLOCK_TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const querySpecMomentSchema = z.strictObject({
  day: z.union([z.literal('today'), z.literal('tomorrow'), z.int().min(0).max(6)]),
  time: z.string().regex(CLOCK_TIME_REGEX),
});
export type QuerySpecMoment = z.infer<typeof querySpecMomentSchema>;

export const querySpecEntitySchema = z.strictObject({
  kind: querySpecEntityKindSchema,
  text: z.string().trim().min(1).max(100),
  resolvedId: z.uuid().optional(),
  resolvedName: z.string().trim().min(1).max(100).optional(),
  confidence: z.number().min(0).max(1).optional(),
});
export type QuerySpecEntity = z.infer<typeof querySpecEntitySchema>;

const nonEmptyShortTerm = z.string().trim().min(1).max(60);

export const querySpecHardSchema = z.strictObject({
  types: z.array(merchantTypeSchema).min(1).max(5).optional(),
  categories: z.array(nonEmptyShortTerm).min(1).max(10).optional(),
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  minPriceCents: z.int().min(0).max(100_000_000).optional(),
  maxPriceCents: z.int().min(0).max(100_000_000).optional(),
  maxSpendPerPersonCents: z.int().min(0).max(100_000_000).optional(),
  priceRanges: z.array(merchantPriceRangeSchema).min(1).max(4).optional(),
  services: z.array(merchantServiceSchema).min(1).max(6).optional(),
  paymentMethods: z.array(merchantPaymentMethodSchema).min(1).max(4).optional(),
  openNow: z.boolean().optional(),
  at: querySpecMomentSchema.optional(),
  near: z.boolean().optional(),
  placeId: z.uuid().optional(),
  placeSlug: placeSlugSchema.optional(),
  maxDistanceMeters: z.int().min(50).max(50_000).optional(),
  minScore: z.number().min(1).max(5).optional(),
  minAspectScore: z
    .strictObject({
      aspect: querySpecReviewAspectSchema,
      min: z.number().min(1).max(5),
    })
    .optional(),
  occasion: occasionSchema.optional(),
  mealTime: mealTimeSchema.optional(),
  serviceMode: serviceModeSchema.optional(),
  maxWaitTime: waitTimeSchema.optional(),
  hasReward: z.boolean().optional(),
  isNew: z.boolean().optional(),
  scope: querySpecScopeSchema.optional(),
});
export type QuerySpecHard = z.infer<typeof querySpecHardSchema>;

export const querySpecExcludeSchema = z.strictObject({
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  types: z.array(merchantTypeSchema).min(1).max(5).optional(),
  categories: z.array(nonEmptyShortTerm).min(1).max(10).optional(),
  terms: z.array(nonEmptyShortTerm).min(1).max(12).optional(),
  merchantIds: z.array(z.uuid()).min(1).max(10).optional(),
  merchantNames: z.array(z.string().trim().min(1).max(100)).min(1).max(10).optional(),
});
export type QuerySpecExclude = z.infer<typeof querySpecExcludeSchema>;

export const querySpecSoftPreferenceSchema = z.strictObject({
  preference: querySpecSoftPreferenceSchemaEnum,
  weight: z.number().min(0.1).max(1).default(0.5),
});
export type QuerySpecSoftPreferenceEntry = z.output<typeof querySpecSoftPreferenceSchema>;

export const querySpecSortClauseSchema = z.strictObject({
  by: querySpecSortKeySchema,
  direction: z.enum(['asc', 'desc']).default('desc'),
  aspect: querySpecReviewAspectSchema.optional(),
});
export type QuerySpecSortClause = z.output<typeof querySpecSortClauseSchema>;

export const querySpecAmbiguityOptionSchema = z.strictObject({
  label: z.string().trim().min(1).max(80),
  value: z.string().trim().min(1).max(80),
  entityId: z.uuid().optional(),
});
export type QuerySpecAmbiguityOption = z.infer<typeof querySpecAmbiguityOptionSchema>;

export const querySpecAmbiguitySchema = z.strictObject({
  type: querySpecAmbiguityTypeSchema,
  field: z.string().trim().min(1).max(40).optional(),
  rawValue: z.string().trim().min(1).max(100).optional(),
  // Pregunta libre que propone el modelo para esta ambigüedad; el servidor la valida (#333, RN-42).
  question: z.string().trim().min(1).max(ASSISTANT_CLARIFICATION_QUESTION_MAX).optional(),
  options: z.array(querySpecAmbiguityOptionSchema).max(6).default([]),
});
export type QuerySpecAmbiguity = z.output<typeof querySpecAmbiguitySchema>;

// Repregunta que propone el modelo (#278, #333): solo las dimensiones cerradas que puede emitir, y
// `question` es texto crudo que el servidor valida antes de mostrarlo (RN-30, RN-42).
export const querySpecClarificationSchema = z
  .strictObject({
    dimension: assistantModelClarificationDimensionSchema,
    question: z.string().trim().min(1).max(ASSISTANT_CLARIFICATION_QUESTION_MAX).optional(),
    options: z
      .array(z.union([z.string().max(40), z.int()]))
      .min(2)
      .max(4),
  })
  .refine(
    ({ dimension, options }) =>
      new Set(options).size === options.length &&
      options.every(
        (value) => assistantClarificationAnswerSchema.safeParse({ dimension, value }).success,
      ),
    { message: 'las opciones tienen que ser valores válidos y distintos de la dimensión' },
  );
export type QuerySpecClarification = z.infer<typeof querySpecClarificationSchema>;

/**
 * Especificación de búsqueda tipada producida por la comprensión de la consulta (#331, D6).
 * El LLM la completa y el servidor la valida, normaliza y vincula antes de ejecutar herramientas.
 */
export const assistantQuerySpecSchema = z.strictObject({
  target: querySpecTargetSchema,
  keywords: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  semantic: z.string().trim().min(2).max(200).optional(),
  entities: z.array(querySpecEntitySchema).max(8).default([]),
  hard: querySpecHardSchema.default({}),
  exclude: querySpecExcludeSchema.default({}),
  soft: z.array(querySpecSoftPreferenceSchema).max(8).default([]),
  sort: z.array(querySpecSortClauseSchema).max(3).default([]),
  groupSize: z.int().min(1).max(30).optional(),
  ambiguity: z.array(querySpecAmbiguitySchema).max(6).default([]),
  clarification: querySpecClarificationSchema.optional(),
});
export type AssistantQuerySpec = z.output<typeof assistantQuerySpecSchema>;
export type AssistantQuerySpecInput = z.input<typeof assistantQuerySpecSchema>;
