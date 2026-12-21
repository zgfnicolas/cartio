import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { createdAt, id, timestamptz, tsvector } from './columns.ts';
import {
  mealTime,
  occasion,
  reviewFlagStatus,
  reviewStatus,
  serviceMode,
  waitTime,
} from './enums.ts';
import { visits } from './loyalty.ts';
import { menuItems } from './menu.ts';

// Solo con visita verificada (RN-10). La ventana de 7 días (RN-12) la controla el servicio.
export const reviews = pgTable(
  'reviews',
  {
    id: id(),
    visitId: uuid().notNull(),
    customerId: uuid().notNull(), // copiados de la visita para consultar rápido
    merchantId: uuid().notNull(),
    overall: smallint().notNull(),
    // Aspectos, momento y modalidad: opcionales (HU-10).
    food: smallint(),
    service: smallint(),
    ambience: smallint(),
    cleanliness: smallint(),
    valueForMoney: smallint(),
    mealTime: mealTime(),
    serviceMode: serviceMode(),
    occasion: occasion(),
    spendPerPersonCents: integer(),
    waitTime: waitTime(),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`), // lista cerrada de etiquetas
    title: text(),
    body: text().notNull(),
    // Versión anonimizada del texto (RN-42, #322): es la única que ve el público, el dueño y el asistente.
    // El original queda para el autor y la moderación del admin. Con redaction_version menor a la vigente
    // (REDACTION_VERSION) la fila todavía no se anonimizó y no se muestra (falla cerrado).
    titleRedacted: text(),
    bodyRedacted: text(),
    redactionVersion: smallint().notNull().default(0),
    wouldReturn: boolean(),
    status: reviewStatus().notNull().default('published'),
    // Moderación (RN-16): quién la ocultó, cuándo y por qué.
    hiddenAt: timestamptz(),
    hiddenBy: uuid(),
    hiddenReason: text(),
    deletedAt: timestamptz(), // borrada por su autor o por su baja (RN-13, RN-23)
    embedding: vector({ dimensions: 384 }),
    // Búsqueda por palabras del asistente (#275): título (peso A) y cuerpo (peso B).
    searchTsv: tsvector()
      .notNull()
      .generatedAlwaysAs(
        sql`setweight(to_tsvector('spanish', f_unaccent(coalesce(title_redacted, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(coalesce(body_redacted, ''))), 'B')`,
      ),
    createdAt: createdAt(),
    editedAt: timestamptz(), // solo dentro de las 48 h (RN-13)
  },
  (t) => [
    primaryKey({ name: 'pk_reviews', columns: [t.id] }),
    // RN-10: la visita tiene que ser de este cliente en este comercio.
    foreignKey({
      name: 'fk_reviews_visit_same_customer_merchant',
      columns: [t.visitId, t.customerId, t.merchantId],
      foreignColumns: [visits.id, visits.customerId, visits.merchantId],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_reviews_hidden_by',
      columns: [t.hiddenBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    unique('uq_reviews_visit').on(t.visitId), // RN-11: una reseña por visita
    unique('uq_reviews_id_merchant').on(t.id, t.merchantId), // para la FK compuesta de review_menu_items
    index('ix_reviews_merchant_published_created')
      .on(t.merchantId, t.createdAt.desc())
      .where(sql`status = 'published'`),
    index('ix_reviews_customer').on(t.customerId),
    // Solo lo que el asistente puede citar (RN-30).
    index('ix_reviews_search')
      .using('gin', t.searchTsv)
      .where(sql`status = 'published' AND deleted_at IS NULL`),
    index('ix_reviews_embedding')
      .using('hnsw', t.embedding.op('vector_cosine_ops'))
      .where(sql`status = 'published' AND deleted_at IS NULL`),
    check(
      'ck_reviews_scores',
      sql`overall BETWEEN 1 AND 5 AND food BETWEEN 1 AND 5 AND service BETWEEN 1 AND 5
        AND ambience BETWEEN 1 AND 5 AND cleanliness BETWEEN 1 AND 5 AND value_for_money BETWEEN 1 AND 5`,
    ),
    check('ck_reviews_spend_per_person', sql`spend_per_person_cents >= 0`),
    check('ck_reviews_title_length', sql`char_length(title) <= 80`),
    check('ck_reviews_body_length', sql`char_length(body) BETWEEN 80 AND 2000`), // RN-10
    check(
      'ck_reviews_hidden_consistency',
      sql`(status = 'hidden') = (hidden_at IS NOT NULL AND hidden_by IS NOT NULL)`,
    ), // RN-16
  ],
);

// Puntaje por plato dentro de una reseña. menu_item_id NULL si eligió "otro" (custom_name).
export const reviewMenuItems = pgTable(
  'review_menu_items',
  {
    id: id(),
    reviewId: uuid().notNull(),
    merchantId: uuid().notNull(),
    menuItemId: uuid(),
    customName: text(),
    score: smallint().notNull(),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`), // jugoso, en su punto, abundante...
    comment: text(),
    // Versión anonimizada (RN-42, #322); se muestra solo si la reseña tiene la versión vigente.
    customNameRedacted: text(),
    commentRedacted: text(),
    recommends: boolean().notNull(),
    embedding: vector({ dimensions: 384 }),
  },
  (t) => [
    primaryKey({ name: 'pk_review_menu_items', columns: [t.id] }),
    foreignKey({
      name: 'fk_review_menu_items_review',
      columns: [t.reviewId, t.merchantId],
      foreignColumns: [reviews.id, reviews.merchantId],
    }).onDelete('cascade'), // parte de la reseña
    // El plato tiene que ser del mismo comercio.
    foreignKey({
      name: 'fk_review_menu_items_menu_item_same_merchant',
      columns: [t.menuItemId, t.merchantId],
      foreignColumns: [menuItems.id, menuItems.merchantId],
    }).onDelete('restrict'),
    uniqueIndex('uq_review_menu_items_review_menu_item')
      .on(t.reviewId, t.menuItemId)
      .where(sql`menu_item_id IS NOT NULL`),
    index('ix_review_menu_items_menu_item')
      .on(t.menuItemId)
      .where(sql`menu_item_id IS NOT NULL`),
    index('ix_review_menu_items_embedding').using('hnsw', t.embedding.op('vector_cosine_ops')),
    check(
      'ck_review_menu_items_custom_name_length',
      sql`char_length(custom_name) BETWEEN 2 AND 80`,
    ),
    check('ck_review_menu_items_score', sql`score BETWEEN 1 AND 5`),
    check('ck_review_menu_items_comment_length', sql`char_length(comment) <= 280`),
    check(
      'ck_review_menu_items_item_or_custom',
      sql`(menu_item_id IS NULL) <> (custom_name IS NULL)`,
    ),
  ],
);

export const reviewPhotos = pgTable(
  'review_photos',
  {
    id: id(),
    reviewId: uuid().notNull(),
    url: text().notNull(),
    sortOrder: smallint().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_review_photos', columns: [t.id] }),
    foreignKey({
      name: 'fk_review_photos_review',
      columns: [t.reviewId],
      foreignColumns: [reviews.id],
    }).onDelete('cascade'),
    unique('uq_review_photos_review_order').on(t.reviewId, t.sortOrder),
    check('ck_review_photos_sort_order', sql`sort_order BETWEEN 0 AND 2`), // hasta 3 fotos
  ],
);

// Respuesta pública del dueño; una por reseña.
export const reviewReplies = pgTable(
  'review_replies',
  {
    reviewId: uuid().notNull(),
    userId: uuid().notNull(),
    body: text().notNull(),
    // Versión anonimizada (RN-42, #322); sin la versión vigente la respuesta no se muestra.
    bodyRedacted: text(),
    redactionVersion: smallint().notNull().default(0),
    createdAt: createdAt(),
    editedAt: timestamptz(),
  },
  (t) => [
    primaryKey({ name: 'pk_review_replies', columns: [t.reviewId] }),
    foreignKey({
      name: 'fk_review_replies_review',
      columns: [t.reviewId],
      foreignColumns: [reviews.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_review_replies_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    check('ck_review_replies_body_length', sql`char_length(body) BETWEEN 1 AND 1000`),
  ],
);

// Cola de moderación: una denuncia por persona y reseña.
export const reviewFlags = pgTable(
  'review_flags',
  {
    id: id(),
    reviewId: uuid().notNull(),
    userId: uuid().notNull(),
    reason: text().notNull(),
    status: reviewFlagStatus().notNull().default('open'),
    resolvedBy: uuid(),
    resolvedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_review_flags', columns: [t.id] }),
    foreignKey({
      name: 'fk_review_flags_review',
      columns: [t.reviewId],
      foreignColumns: [reviews.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_review_flags_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_review_flags_resolved_by',
      columns: [t.resolvedBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    unique('uq_review_flags_review_user').on(t.reviewId, t.userId),
    index('ix_review_flags_open_created')
      .on(t.createdAt)
      .where(sql`status = 'open'`),
    check('ck_review_flags_reason_length', sql`char_length(reason) BETWEEN 5 AND 500`),
    check(
      'ck_review_flags_resolved_consistency',
      sql`(status = 'open') = (resolved_at IS NULL AND resolved_by IS NULL)`,
    ),
  ],
);
