import { z } from 'zod';
import { placeSlugSchema } from './agent-catalog.ts';
import { merchantTypeSchema } from './merchants.ts';
import { occasionSchema } from './reviews.ts';

// Memoria de preferencias del asistente (RN-43, #327). Las claves son una lista cerrada alineada con el
// vocabulario del catálogo: así una preferencia se convierte directo en un filtro o un peso (RN-30).
export const ASSISTANT_MEMORY_KEYS = [
  'diet',
  'avoid',
  'budget',
  'area',
  'likes_type',
  'dislikes_type',
  'occasion_default',
] as const;
export const assistantMemoryKeySchema = z.enum(ASSISTANT_MEMORY_KEYS);
export type AssistantMemoryKey = z.infer<typeof assistantMemoryKeySchema>;

// `fact` queda reservado para las memorias libres (#328).
export const ASSISTANT_MEMORY_KINDS = ['preference'] as const;
export const assistantMemoryKindSchema = z.enum(ASSISTANT_MEMORY_KINDS);

// `negative` es una negación explícita ("ya no soy vegano"): borra la preferencia (RN-43).
export const ASSISTANT_MEMORY_POLARITIES = ['positive', 'negative'] as const;
export const assistantMemoryPolaritySchema = z.enum(ASSISTANT_MEMORY_POLARITIES);
export type AssistantMemoryPolarity = z.infer<typeof assistantMemoryPolaritySchema>;

export const ASSISTANT_MEMORY_SOURCES = ['explicit', 'inferred'] as const;
export const assistantMemorySourceSchema = z.enum(ASSISTANT_MEMORY_SOURCES);
export type AssistantMemorySource = z.infer<typeof assistantMemorySourceSchema>;

export const ASSISTANT_MEMORY_STATUSES = ['active', 'pending'] as const;
export const assistantMemoryStatusSchema = z.enum(ASSISTANT_MEMORY_STATUSES);
export type AssistantMemoryStatus = z.infer<typeof assistantMemoryStatusSchema>;

/** Claves con varios valores activos a la vez (una fila por valor); las demás tienen uno solo. */
export const ASSISTANT_MEMORY_MULTI_VALUE_KEYS: readonly AssistantMemoryKey[] = [
  'avoid',
  'likes_type',
  'dislikes_type',
];

export function isMultiValueMemoryKey(key: AssistantMemoryKey): boolean {
  return ASSISTANT_MEMORY_MULTI_VALUE_KEYS.includes(key);
}

export const ASSISTANT_MEMORY_MAX_PER_CUSTOMER = 20;
export const ASSISTANT_MEMORY_MAX_CANDIDATES = 5;
export const ASSISTANT_FACT_MAX_CANDIDATES = 3;

const dietValueSchema = z.enum(['gluten_free', 'vegan', 'vegetarian', 'lactose_free']);
// Un término acotado (etiqueta, categoría o plato) que la persona nombró en su pregunta: el servidor exige
// que aparezca en esa frase y que no tenga datos personales. No se valida contra el vocabulario.
const avoidValueSchema = z
  .string()
  .trim()
  .min(2)
  .max(60)
  .regex(/^[\p{L}\p{N} _-]+$/u);
// `range:N` (rango de precio de 1 a 4) o `max_spend_cents:N` (tope por persona, en centavos de ARS).
const budgetValueSchema = z.string().regex(/^(range:[1-4]|max_spend_cents:[1-9]\d{3,8})$/);

const MEMORY_VALUE_SCHEMAS: Record<AssistantMemoryKey, z.ZodType<string>> = {
  diet: dietValueSchema,
  avoid: avoidValueSchema,
  budget: budgetValueSchema,
  area: placeSlugSchema,
  likes_type: merchantTypeSchema,
  dislikes_type: merchantTypeSchema,
  occasion_default: occasionSchema,
};

export function isValidMemoryValue(key: AssistantMemoryKey, value: string): boolean {
  return MEMORY_VALUE_SCHEMAS[key].safeParse(value).success;
}

const memoryValueTextSchema = z.string().trim().min(1).max(60);

/**
 * Candidato que propone el modelo en la comprensión (#331). Es solo una propuesta: el servidor lo
 * clasifica con reglas antes de guardar nada (RN-43). `evidence` es la frase exacta de la pregunta.
 */
export const assistantMemoryCandidateSchema = z
  .strictObject({
    key: assistantMemoryKeySchema,
    value: memoryValueTextSchema,
    polarity: assistantMemoryPolaritySchema,
    source: assistantMemorySourceSchema,
    evidence: z.string().trim().min(2).max(200),
  })
  .refine((candidate) => isValidMemoryValue(candidate.key, candidate.value), {
    message: 'el valor no es válido para la clave',
    path: ['value'],
  });
export type AssistantMemoryCandidate = z.infer<typeof assistantMemoryCandidateSchema>;

/** Referencia corta (`m1`, `m2`…) a un dato libre que el servidor le mostró al modelo en esta solicitud. */
export const assistantFactRefSchema = z.string().regex(/^m[1-9]\d?$/);

/**
 * Dato libre que propone el modelo en la comprensión (#328): una frase corta sobre los gustos o hábitos
 * del propio cliente. Es solo una propuesta; el servidor la clasifica con reglas (RN-43). `sameAs` y
 * `contradicts` apuntan a un dato recuperado y son excluyentes.
 */
export const assistantFactCandidateSchema = z
  .strictObject({
    text: z.string().trim().min(8).max(160),
    source: assistantMemorySourceSchema,
    importance: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    evidence: z.string().trim().min(2).max(200),
    sameAs: assistantFactRefSchema.optional(),
    contradicts: assistantFactRefSchema.optional(),
  })
  .refine((candidate) => !(candidate.sameAs && candidate.contradicts), {
    message: 'sameAs y contradicts son excluyentes',
    path: ['contradicts'],
  });
export type AssistantFactCandidate = z.infer<typeof assistantFactCandidateSchema>;

/** Preferencia guardada, tal como la ve el cliente en su perfil. */
export const assistantMemorySchema = z.strictObject({
  id: z.uuid(),
  kind: assistantMemoryKindSchema,
  key: assistantMemoryKeySchema,
  value: z.string().min(1).max(60),
  source: assistantMemorySourceSchema,
  status: assistantMemoryStatusSchema,
  label: z.string().min(1).max(120),
  lastUsedAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type AssistantMemory = z.infer<typeof assistantMemorySchema>;

/** Dato libre guardado (#328), tal como lo ve el cliente en su perfil: su propio texto, ya anonimizado. */
export const assistantFactMemorySchema = z.strictObject({
  id: z.uuid(),
  text: z.string().min(8).max(160),
  source: assistantMemorySourceSchema,
  status: assistantMemoryStatusSchema,
  lastUsedAt: z.iso.datetime({ offset: true }),
  expiresAt: z.iso.datetime({ offset: true }),
});
export type AssistantFactMemory = z.infer<typeof assistantFactMemorySchema>;

export const assistantMemoryListResponseSchema = z.strictObject({
  enabled: z.boolean(),
  memories: z.array(assistantMemorySchema).max(ASSISTANT_MEMORY_MAX_PER_CUSTOMER),
  // `default([])`: una web nueva contra una API anterior a #328 sigue funcionando.
  facts: z.array(assistantFactMemorySchema).max(ASSISTANT_MEMORY_MAX_PER_CUSTOMER).default([]),
});
export type AssistantMemoryListResponse = z.infer<typeof assistantMemoryListResponseSchema>;

export const assistantMemorySettingsRequestSchema = z.strictObject({ enabled: z.boolean() });
export type AssistantMemorySettingsRequest = z.infer<typeof assistantMemorySettingsRequestSchema>;

export const assistantMemoryIdParamsSchema = z.strictObject({ memoryId: z.uuid() });

/** Preferencia que el servidor aplicó a una consulta: la respuesta dice "Tuve en cuenta que …". */
export const assistantAppliedPreferenceSchema = z.strictObject({
  key: assistantMemoryKeySchema,
  value: z.string().min(1).max(60),
  label: z.string().min(1).max(120),
});
export type AssistantAppliedPreference = z.infer<typeof assistantAppliedPreferenceSchema>;

/** Dato libre que el modelo usó para entender una consulta (#328): la respuesta lo dice con sus palabras. */
export const assistantAppliedFactSchema = z.strictObject({ text: z.string().min(8).max(160) });
export type AssistantAppliedFact = z.infer<typeof assistantAppliedFactSchema>;

const DIET_LABELS: Record<z.infer<typeof dietValueSchema>, string> = {
  vegan: 'sos vegano',
  vegetarian: 'sos vegetariano',
  gluten_free: 'comés sin TACC',
  lactose_free: 'comés sin lactosa',
};

const TYPE_LABELS: Record<z.infer<typeof merchantTypeSchema>, string> = {
  restaurant: 'los restaurantes',
  cafe: 'las cafeterías',
  ice_cream_shop: 'las heladerías',
  fast_food: 'los locales de comida rápida',
  bakery: 'las panaderías',
};

const OCCASION_LABELS: Record<z.infer<typeof occasionSchema>, string> = {
  solo: 'salís solo',
  couple: 'salís en pareja',
  family: 'salís en familia',
  friends: 'salís con amigos',
  work: 'salís por trabajo',
};

const ARS = new Intl.NumberFormat('es-AR');

function humanizeSlug(slug: string): string {
  return slug.replaceAll('-', ' ');
}

/**
 * Texto fijo en español rioplatense de una preferencia, en segunda persona: "sos vegano".
 * Sale del servidor y de la lista cerrada, nunca del modelo (RN-30, RN-43). Un valor inválido no
 * devuelve texto: quien llama no tiene que mostrar ni aplicar algo que no puede describir.
 */
export function describeAssistantMemory(key: AssistantMemoryKey, value: string): string | null {
  if (!isValidMemoryValue(key, value)) return null;
  switch (key) {
    case 'diet':
      return DIET_LABELS[value as keyof typeof DIET_LABELS];
    case 'avoid':
      return `evitás ${value}`;
    case 'budget': {
      const [kind, amount = ''] = value.split(':');
      return kind === 'range'
        ? `tu presupuesto llega hasta ${'$'.repeat(Number(amount))}`
        : `gastás hasta $${ARS.format(Number(amount) / 100)} por persona`;
    }
    case 'area':
      return `buscás por ${humanizeSlug(value)}`;
    case 'likes_type':
      return `te gustan ${TYPE_LABELS[value as keyof typeof TYPE_LABELS]}`;
    case 'dislikes_type':
      return `no te gustan ${TYPE_LABELS[value as keyof typeof TYPE_LABELS]}`;
    case 'occasion_default':
      return OCCASION_LABELS[value as keyof typeof OCCASION_LABELS];
  }
}
