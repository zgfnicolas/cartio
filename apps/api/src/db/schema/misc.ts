import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { createdAt, id } from './columns.ts';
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
