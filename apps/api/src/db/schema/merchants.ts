import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  doublePrecision,
  foreignKey,
  geometry,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  smallint,
  text,
  time,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { users } from './auth.ts';
import { createdAt, id, tsvector, updatedAt } from './columns.ts';
import { merchantRole } from './enums.ts';

// Lista cerrada de tipos de comercio. El slug va en inglés; name es el texto en español.
export const merchantTypes = pgTable(
  'merchant_types',
  {
    slug: text().notNull(),
    name: text().notNull(),
    sortOrder: smallint().notNull().default(0),
  },
  (t) => [
    primaryKey({ name: 'pk_merchant_types', columns: [t.slug] }),
    unique('uq_merchant_types_name').on(t.name),
    check('ck_merchant_types_slug_format', sql`slug ~ '^[a-z_]+$'`),
  ],
);

// Un comercio se desactiva (active = false), no se borra: todo lo que cuelga usa RESTRICT.
export const merchants = pgTable(
  'merchants',
  {
    id: id(),
    name: text().notNull(),
    slug: text().notNull(),
    typeSlug: text().notNull(),
    description: text(),
    logoUrl: text(),
    coverUrl: text(),
    address: text().notNull(),
    // Longitud, latitud. Para metros se castea a geography (RN-04, cerca tuyo).
    location: geometry({ type: 'point', mode: 'xy', srid: 4326 }).notNull(),
    phone: text(),
    whatsapp: text(),
    socialLinks: jsonb().notNull().default({}),
    paymentMethods: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    services: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`), // delivery, takeaway, pet_friendly...
    priceRange: smallint().notNull(),
    // Suma y cantidad de la puntuación general de las reseñas publicadas; Puntuación = suma / cantidad (RN-14).
    scoreSum: integer().notNull().default(0),
    reviewCount: integer().notNull().default(0),
    active: boolean().notNull().default(true),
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
    primaryKey({ name: 'pk_merchants', columns: [t.id] }),
    foreignKey({
      name: 'fk_merchants_type',
      columns: [t.typeSlug],
      foreignColumns: [merchantTypes.slug],
    }).onDelete('restrict'),
    unique('uq_merchants_slug').on(t.slug),
    index('ix_merchants_location').using('gist', t.location),
    // El cast a geography no usa el índice de geometry: las consultas en metros repiten esta expresión.
    index('ix_merchants_location_geography').using('gist', sql`(location::geography)`),
    index('ix_merchants_search').using('gin', t.searchTsv),
    // Errores de tipeo en el nombre ("fogon"): trigramas sin tildes ni mayúsculas.
    index('ix_merchants_name_trgm').using('gin', sql`f_unaccent(lower(name)) gin_trgm_ops`),
    index('ix_merchants_type_active')
      .on(t.typeSlug)
      .where(sql`active`),
    check('ck_merchants_name_length', sql`char_length(name) BETWEEN 2 AND 80`),
    check('ck_merchants_slug_format', sql`slug ~ '^[a-z0-9-]+$'`),
    check('ck_merchants_price_range', sql`price_range BETWEEN 1 AND 4`),
    check('ck_merchants_review_count', sql`review_count >= 0`),
    check('ck_merchants_score_sum', sql`score_sum BETWEEN review_count AND review_count * 5`),
  ],
);

// Franjas por día, en hora de Argentina (RN-40). Si closes_at < opens_at, termina al día siguiente.
export const openingHours = pgTable(
  'opening_hours',
  {
    id: id(),
    merchantId: uuid().notNull(),
    dayOfWeek: smallint().notNull(), // 0 = domingo
    opensAt: time().notNull(),
    closesAt: time().notNull(),
  },
  (t) => [
    primaryKey({ name: 'pk_opening_hours', columns: [t.id] }),
    foreignKey({
      name: 'fk_opening_hours_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
    index('ix_opening_hours_merchant_day').on(t.merchantId, t.dayOfWeek),
    check('ck_opening_hours_day_of_week', sql`day_of_week BETWEEN 0 AND 6`),
    // 00:00–00:00 = abierto las 24 h (RN-41).
    check(
      'ck_opening_hours_distinct_times',
      sql`opens_at <> closes_at OR (opens_at = '00:00' AND closes_at = '00:00')`,
    ),
  ],
);

// Dueño (uno por comercio) y empleados. Se consulta en cada pedido (RN-21).
export const merchantMembers = pgTable(
  'merchant_members',
  {
    userId: uuid().notNull(),
    merchantId: uuid().notNull(),
    role: merchantRole().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_merchant_members', columns: [t.userId, t.merchantId] }),
    foreignKey({
      name: 'fk_merchant_members_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    foreignKey({
      name: 'fk_merchant_members_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
    index('ix_merchant_members_merchant').on(t.merchantId),
    uniqueIndex('uq_merchant_members_one_owner')
      .on(t.merchantId)
      .where(sql`role = 'owner'`),
  ],
);

// Lugares y zonas con nombre de Corrientes capital para búsquedas del asistente (#325).
export const places = pgTable(
  'places',
  {
    id: id(),
    slug: text().notNull(),
    name: text().notNull(),
    aliases: text()
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    center: geometry({ type: 'point', mode: 'xy', srid: 4326 }).notNull(),
    radiusMeters: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_places', columns: [t.id] }),
    unique('uq_places_slug').on(t.slug),
    index('ix_places_center').using('gist', t.center),
    index('ix_places_center_geography').using('gist', sql`(center::geography)`),
    index('ix_places_name_trgm').using('gin', sql`f_unaccent(lower(name)) gin_trgm_ops`),
    check('ck_places_slug_format', sql`slug ~ '^[a-z0-9-]+$'`),
    check('ck_places_name_length', sql`char_length(name) BETWEEN 2 AND 80`),
    check('ck_places_radius_meters', sql`radius_meters BETWEEN 100 AND 20000`),
  ],
);

// Metas de OKR configurables por el dueño para el tablero de métricas del comercio.
export const merchantOkrTargets = pgTable(
  'merchant_okr_targets',
  {
    merchantId: uuid().notNull(),
    metricKey: text()
      .$type<
        | 'visits_total'
        | 'returning_rate_pct'
        | 'average_score'
        | 'review_reply_rate_pct'
        | 'redemption_rate_pct'
        | 'review_conversion_pct'
      >()
      .notNull(),
    targetValue: doublePrecision().notNull(),
    periodKind: text().$type<'monthly' | 'quarterly'>().notNull().default('monthly'),
    updatedBy: uuid().notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_merchant_okr_targets', columns: [t.merchantId, t.metricKey] }),
    foreignKey({
      name: 'fk_merchant_okr_targets_merchant',
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete('restrict'),
    foreignKey({
      name: 'fk_merchant_okr_targets_updated_by',
      columns: [t.updatedBy],
      foreignColumns: [users.id],
    }).onDelete('restrict'),
    check(
      'ck_merchant_okr_targets_metric_key',
      sql`metric_key IN ('visits_total', 'returning_rate_pct', 'average_score', 'review_reply_rate_pct', 'redemption_rate_pct', 'review_conversion_pct')`,
    ),
    check('ck_merchant_okr_targets_target_value', sql`target_value > 0`),
    check('ck_merchant_okr_targets_period_kind', sql`period_kind IN ('monthly', 'quarterly')`),
  ],
);
