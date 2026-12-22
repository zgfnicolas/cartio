import { sql } from 'drizzle-orm';
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';
import {
  SEARCH_SYNONYM_TARGET_KINDS,
  type SearchSynonymTargetKind,
} from '../../modules/assistant/assistant-search-synonyms.catalog.ts';
import { merchants } from './merchants.ts';

// Comercios guardados por el cliente.
export const favorites = pgTable(
  'favorites',
  {
    customerId: uuid().notNull(),
    merchantId: uuid().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_favorites', columns: [t.customerId, t.merchantId] }),
    foreignKey({
      name: 'fk_favorites_customer',
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_favorites_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
  ],
);

// Registro de consultas al asistente, para el límite diario (RN-31).
export const assistantQueries = pgTable(
  'assistant_queries',
  {
    id: id(),
    customerId: uuid().notNull(),
    question: text().notNull(),
    toolsUsed: jsonb().notNull().default([]),
    answer: text(),
    // Tipo de respuesta (#278): una repregunta no descuenta de las 20 consultas con respuesta (RN-31).
    kind: text().$type<'reply' | 'abstention' | 'clarification'>().notNull().default('reply'),
    // Tokens de Groq de la consulta, para el tope diario por servidor (RN-31).
    promptTokens: integer().notNull().default(0),
    completionTokens: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_queries', columns: [t.id] }),
    foreignKey({
      name: 'fk_assistant_queries_customer',
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    index('ix_assistant_queries_customer_created').on(t.customerId, t.createdAt.desc()),
    index('ix_assistant_queries_created').on(t.createdAt),
    check('ck_assistant_queries_question_length', sql`char_length(question) BETWEEN 1 AND 500`),
    check('ck_assistant_queries_kind', sql`kind IN ('reply', 'abstention', 'clarification')`),
    check('ck_assistant_queries_tokens', sql`prompt_tokens >= 0 AND completion_tokens >= 0`),
  ],
);

// Estado persistido por entrada de la cadena de proveedores de IA (RN-44, #324).
export const assistantProviderState = pgTable(
  'assistant_provider_state',
  {
    providerKey: text().notNull(),
    pausedUntil: timestamptz(),
    pauseReason: text().$type<'rate_limit_minute' | 'rate_limit_daily' | 'transient'>(),
    tokensUsedToday: integer().notNull().default(0),
    usageDay: date({ mode: 'string' }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_provider_state', columns: [t.providerKey] }),
    check(
      'ck_assistant_provider_state_key_length',
      sql`char_length(provider_key) BETWEEN 3 AND 160`,
    ),
    check('ck_assistant_provider_state_tokens', sql`tokens_used_today >= 0`),
    check(
      'ck_assistant_provider_state_pause_reason',
      sql`pause_reason IS NULL OR pause_reason IN ('rate_limit_minute', 'rate_limit_daily', 'transient')`,
    ),
  ],
);

// Caché semántico de planes/especificaciones validadas del asistente (RN-45, #326).
// Solo guarda preguntas ya anonimizadas (RN-42); la limpieza ocurre al escribir, sin cron.
export const assistantPlanCache = pgTable(
  'assistant_plan_cache',
  {
    id: id(),
    questionNormalized: text().notNull(),
    embedding: vector({ dimensions: 384 }).notNull(),
    spec: jsonb().notNull(),
    promptVersion: text().notNull(),
    hits: integer().notNull().default(0),
    createdAt: createdAt(),
    lastUsedAt: timestamptz().notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'pk_assistant_plan_cache', columns: [t.id] }),
    unique('uq_assistant_plan_cache_question').on(t.questionNormalized),
    index('ix_assistant_plan_cache_embedding').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('ix_assistant_plan_cache_prompt_version').on(t.promptVersion),
    index('ix_assistant_plan_cache_eviction').on(t.lastUsedAt, t.hits),
    check(
      'ck_assistant_plan_cache_question_length',
      sql`char_length(question_normalized) BETWEEN 1 AND 500`,
    ),
    check(
      'ck_assistant_plan_cache_prompt_version_length',
      sql`char_length(prompt_version) BETWEEN 1 AND 64`,
    ),
    check('ck_assistant_plan_cache_hits', sql`hits >= 0`),
  ],
);

export { SEARCH_SYNONYM_TARGET_KINDS, type SearchSynonymTargetKind };

// Diccionario curado de sinónimos, lunfardo y regionalismos para comprensión de consultas (#331).
export const searchSynonyms = pgTable(
  'search_synonyms',
  {
    id: id(),
    term: text().notNull(),
    targetKind: text().$type<SearchSynonymTargetKind>().notNull(),
    targetValue: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_search_synonyms', columns: [t.id] }),
    unique('uq_search_synonyms_term').on(t.term),
    index('ix_search_synonyms_target_kind').on(t.targetKind),
    check('ck_search_synonyms_term_length', sql`char_length(term) BETWEEN 1 AND 80`),
    check(
      'ck_search_synonyms_target_value_length',
      sql`char_length(target_value) BETWEEN 1 AND 80`,
    ),
    check(
      'ck_search_synonyms_target_kind',
      sql`target_kind IN ('canonical_term', 'menu_item_tag', 'merchant_type', 'menu_category', 'service', 'payment_method', 'occasion', 'meal_time', 'service_mode', 'wait_time', 'review_tag')`,
    ),
  ],
);

// Header Idempotency-Key de POST /visits y /redemptions: un reintento devuelve la misma respuesta.
export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    userId: uuid().notNull(),
    key: text().notNull(),
    route: text().notNull(),
    requestHash: text().notNull(), // la misma clave con otro cuerpo responde 422
    httpStatus: smallint().notNull(),
    response: jsonb().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_idempotency_keys', columns: [t.userId, t.route, t.key] }),
    foreignKey({
      name: 'fk_idempotency_keys_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    check('ck_idempotency_keys_key_length', sql`char_length(key) BETWEEN 8 AND 100`),
  ],
);
