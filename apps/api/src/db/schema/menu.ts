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
  uuid,
  vector,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz, tsvector, updatedAt } from './columns.ts';
import { merchants } from './merchants.ts';

export const menuCategories = pgTable(
  'menu_categories',
  {
    id: id(),
    merchantId: uuid().notNull(),
    name: text().notNull(),
    sortOrder: smallint().notNull().default(0),
    // Búsqueda por palabras del asistente (#276): el plato también se encuentra por su categoría
    // ("hamburgesa" está en la categoría "Hamburguesas", no en el nombre "Smash clásica").
    searchTsv: tsvector()
      .notNull()
      .generatedAlwaysAs(sql`to_tsvector('spanish', f_unaccent(coalesce(name, '')))`),
  },
  (t) => [
    primaryKey({ name: 'pk_menu_categories', columns: [t.id] }),
    foreignKey({
      name: 'fk_menu_categories_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
    unique('uq_menu_categories_merchant_name').on(t.merchantId, t.name),
    unique('uq_menu_categories_id_merchant').on(t.id, t.merchantId), // para la FK compuesta de menu_items
    index('ix_menu_categories_search').using('gin', t.searchTsv),
    // Errores de tipeo en la categoría: trigramas sin tildes ni mayúsculas.
    index('ix_menu_categories_name_trgm').using('gin', sql`f_unaccent(lower(name)) gin_trgm_ops`),
    check('ck_menu_categories_name_length', sql`char_length(name) BETWEEN 1 AND 60`),
  ],
);

// Un producto sale del menú con available = false; no se borra (lo referencian las reseñas).
export const menuItems = pgTable(
  'menu_items',
  {
    id: id(),
    merchantId: uuid().notNull(),
    categoryId: uuid().notNull(),
    name: text().notNull(),
    description: text(),
    priceCents: integer().notNull(),
    photoUrl: text(),
    tags: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`), // gluten_free, vegan, spicy...
    available: boolean().notNull().default(true), // false = agotado: sigue en el menú, tachado
    archivedAt: timestamptz(), // salió del menú; no se borra (RN-26)
    sortOrder: smallint().notNull().default(0),
    // Suma y cantidad del puntaje del producto en las reseñas publicadas; Puntuación = suma / cantidad (RN-14).
    scoreSum: integer().notNull().default(0),
    reviewCount: integer().notNull().default(0),
    embedding: vector({ dimensions: 384 }), // multilingual-e5-small
    // Búsqueda por palabras del asistente (#275): nombre (peso A) y descripción (peso C).
    searchTsv: tsvector()
      .notNull()
      .generatedAlwaysAs(
        sql`setweight(to_tsvector('spanish', f_unaccent(coalesce(name, ''))), 'A') || setweight(to_tsvector('spanish', f_unaccent(coalesce(description, ''))), 'C')`,
      ),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_menu_items', columns: [t.id] }),
    foreignKey({
      name: 'fk_menu_items_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
    // La categoría tiene que ser del mismo comercio.
    foreignKey({
      name: 'fk_menu_items_category_same_merchant',
      columns: [t.categoryId, t.merchantId],
      foreignColumns: [menuCategories.id, menuCategories.merchantId],
    }).onDelete('restrict'),
    unique('uq_menu_items_id_merchant').on(t.id, t.merchantId), // para FKs compuestas
    index('ix_menu_items_merchant_category_order').on(t.merchantId, t.categoryId, t.sortOrder),
    index('ix_menu_items_embedding').using('hnsw', t.embedding.op('vector_cosine_ops')),
    index('ix_menu_items_search').using('gin', t.searchTsv),
    // Errores de tipeo en el nombre ("milaneza"): trigramas sin tildes ni mayúsculas.
    index('ix_menu_items_name_trgm').using('gin', sql`f_unaccent(lower(name)) gin_trgm_ops`),
    check('ck_menu_items_name_length', sql`char_length(name) BETWEEN 1 AND 80`),
    check('ck_menu_items_price_cents', sql`price_cents >= 0`),
    check('ck_menu_items_review_count', sql`review_count >= 0`),
    check('ck_menu_items_score_sum', sql`score_sum BETWEEN review_count AND review_count * 5`),
  ],
);
