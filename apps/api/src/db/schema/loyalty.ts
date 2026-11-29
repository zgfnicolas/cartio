import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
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
} from "drizzle-orm/pg-core";
import { users } from "./auth.ts";
import { createdAt, id, timestamptz, updatedAt } from "./columns.ts";
import { qrTokenType, redemptionStatus, rewardType, visitMethod } from "./enums.ts";
import { menuItems } from "./menu.ts";
import { merchants } from "./merchants.ts";

// Condiciones de los sellos de cada comercio.
export const stampPrograms = pgTable(
  "stamp_programs",
  {
    merchantId: uuid().notNull(),
    expirationDays: integer().notNull().default(180), // RN-06
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "pk_stamp_programs", columns: [t.merchantId] }),
    foreignKey({
      name: "fk_stamp_programs_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    check("ck_stamp_programs_expiration_days", sql`expiration_days > 0`),
  ],
);

// menu_item: producto gratis; add_on: extra (menu_item_id es el extra); discount: porcentaje.
export const rewards = pgTable(
  "rewards",
  {
    id: id(),
    merchantId: uuid().notNull(),
    name: text().notNull(),
    description: text(),
    type: rewardType().notNull(),
    stampCost: smallint().notNull(),
    menuItemId: uuid(),
    discountPercent: smallint(),
    dailyLimit: integer(),
    active: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "pk_rewards", columns: [t.id] }),
    foreignKey({
      name: "fk_rewards_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    // El producto tiene que ser del mismo comercio.
    foreignKey({
      name: "fk_rewards_menu_item_same_merchant",
      columns: [t.menuItemId, t.merchantId],
      foreignColumns: [menuItems.id, menuItems.merchantId],
    }).onDelete("restrict"),
    unique("uq_rewards_id_merchant").on(t.id, t.merchantId), // para la FK compuesta de redemptions
    index("ix_rewards_merchant_active").on(t.merchantId).where(sql`active`),
    check("ck_rewards_name_length", sql`char_length(name) BETWEEN 2 AND 80`),
    check("ck_rewards_stamp_cost", sql`stamp_cost BETWEEN 1 AND 50`),
    check("ck_rewards_discount_percent", sql`discount_percent BETWEEN 1 AND 100`),
    check("ck_rewards_daily_limit", sql`daily_limit > 0`),
    check("ck_rewards_discount_has_percent", sql`type <> 'discount' OR discount_percent IS NOT NULL`),
    check("ck_rewards_item_has_menu_item", sql`type = 'discount' OR menu_item_id IS NOT NULL`),
  ],
);

// Tokens de los dos QR: firmados, de un solo uso, vencen a los 60 s (RN-03).
export const qrTokens = pgTable(
  "qr_tokens",
  {
    jti: uuid().notNull(), // id del token firmado
    type: qrTokenType().notNull(),
    customerId: uuid(),
    merchantId: uuid(),
    issuedBy: uuid(), // empleado que generó el QR del local
    issuedAt: timestamptz().notNull().defaultNow(),
    expiresAt: timestamptz().notNull(), // emisión + 60 s (RN-03)
    usedAt: timestamptz(),
    usedBy: uuid(),
  },
  (t) => [
    primaryKey({ name: "pk_qr_tokens", columns: [t.jti] }),
    foreignKey({
      name: "fk_qr_tokens_customer",
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_qr_tokens_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_qr_tokens_issued_by",
      columns: [t.issuedBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_qr_tokens_used_by",
      columns: [t.usedBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    index("ix_qr_tokens_unused_expires").on(t.expiresAt).where(sql`used_at IS NULL`),
    check("ck_qr_tokens_expires_after_issued", sql`expires_at > issued_at`),
    check("ck_qr_tokens_max_ttl", sql`expires_at <= issued_at + interval '60 seconds'`), // RN-03
    check(
      "ck_qr_tokens_type_fields",
      sql`(type = 'customer' AND customer_id IS NOT NULL AND merchant_id IS NULL)
        OR (type = 'merchant' AND merchant_id IS NOT NULL AND issued_by IS NOT NULL AND customer_id IS NULL)`,
    ),
    check("ck_qr_tokens_used_consistency", sql`(used_at IS NULL) = (used_by IS NULL)`),
  ],
);

// Prueba de compra: habilita el sello (RN-01) y la reseña (RN-10). No se borra; se anula.
export const visits = pgTable(
  "visits",
  {
    id: id(),
    customerId: uuid().notNull(),
    merchantId: uuid().notNull(),
    method: visitMethod().notNull(),
    staffId: uuid(),
    tokenJti: uuid().notNull(),
    // Día de negocio en hora de Argentina; lo llena el servicio con BUSINESS_TZ (RN-40).
    businessDate: date({ mode: "string" }).notNull(),
    createdAt: createdAt(),
    voided: boolean().notNull().default(false),
    voidedBy: uuid(),
    voidedAt: timestamptz(),
    voidReason: text(),
  },
  (t) => [
    primaryKey({ name: "pk_visits", columns: [t.id] }),
    foreignKey({
      name: "fk_visits_customer",
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_visits_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    foreignKey({ name: "fk_visits_staff", columns: [t.staffId], foreignColumns: [users.id] }).onDelete(
      "restrict",
    ),
    foreignKey({
      name: "fk_visits_qr_token",
      columns: [t.tokenJti],
      foreignColumns: [qrTokens.jti],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_visits_voided_by",
      columns: [t.voidedBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    unique("uq_visits_token_jti").on(t.tokenJti), // un token, una visita (RN-03)
    unique("uq_visits_customer_merchant_business_date").on(
      t.customerId,
      t.merchantId,
      t.businessDate,
    ), // RN-02
    unique("uq_visits_id_customer_merchant").on(t.id, t.customerId, t.merchantId), // FK de reviews
    index("ix_visits_merchant_created").on(t.merchantId, t.createdAt.desc()),
    index("ix_visits_customer_created").on(t.customerId, t.createdAt.desc()),
    check("ck_visits_staff_not_customer", sql`staff_id IS NULL OR staff_id <> customer_id`), // RN-08
    check("ck_visits_voided_consistency", sql`voided = (voided_at IS NOT NULL)`),
  ],
);

// pending → delivered | expired. Los sellos se descuentan al entregar (RN-07, RN-09).
export const redemptions = pgTable(
  "redemptions",
  {
    id: id(),
    customerId: uuid().notNull(),
    merchantId: uuid().notNull(),
    rewardId: uuid().notNull(),
    code: text().notNull(),
    status: redemptionStatus().notNull().default("pending"),
    createdAt: createdAt(),
    expiresAt: timestamptz()
      .notNull()
      .default(sql`now() + interval '15 minutes'`), // RN-07
    deliveredBy: uuid(),
    deliveredAt: timestamptz(),
  },
  (t) => [
    primaryKey({ name: "pk_redemptions", columns: [t.id] }),
    foreignKey({
      name: "fk_redemptions_customer",
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_redemptions_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    // La recompensa tiene que ser del mismo comercio.
    foreignKey({
      name: "fk_redemptions_reward_same_merchant",
      columns: [t.rewardId, t.merchantId],
      foreignColumns: [rewards.id, rewards.merchantId],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_redemptions_delivered_by",
      columns: [t.deliveredBy],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    uniqueIndex("uq_redemptions_pending_code")
      .on(t.merchantId, t.code)
      .where(sql`status = 'pending'`),
    index("ix_redemptions_customer_created").on(t.customerId, t.createdAt.desc()),
    check("ck_redemptions_code_format", sql`code ~ '^[0-9]{6}$'`),
    check(
      "ck_redemptions_delivered_consistency",
      sql`(status = 'delivered') = (delivered_by IS NOT NULL AND delivered_at IS NOT NULL)`,
    ),
    check(
      "ck_redemptions_delivered_by_not_customer",
      sql`delivered_by IS NULL OR delivered_by <> customer_id`,
    ), // RN-08
  ],
);

// Una fila por sello. Saldo = sellos con redemption_id NULL y expires_at > now().
export const stamps = pgTable(
  "stamps",
  {
    id: id(),
    customerId: uuid().notNull(),
    merchantId: uuid().notNull(),
    visitId: uuid().notNull(),
    createdAt: createdAt(),
    expiresAt: timestamptz().notNull(), // created_at + stamp_programs.expiration_days (RN-06)
    redemptionId: uuid(), // canje que lo consumió (RN-09)
  },
  (t) => [
    primaryKey({ name: "pk_stamps", columns: [t.id] }),
    foreignKey({
      name: "fk_stamps_customer",
      columns: [t.customerId],
      foreignColumns: [users.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_stamps_merchant",
      columns: [t.merchantId],
      foreignColumns: [merchants.id],
    }).onDelete("restrict"),
    // RN-01: el sello es del mismo cliente y comercio que la visita que lo generó.
    foreignKey({
      name: "fk_stamps_visit_same_customer_merchant",
      columns: [t.visitId, t.customerId, t.merchantId],
      foreignColumns: [visits.id, visits.customerId, visits.merchantId],
    }).onDelete("restrict"),
    foreignKey({
      name: "fk_stamps_redemption",
      columns: [t.redemptionId],
      foreignColumns: [redemptions.id],
    }).onDelete("restrict"),
    unique("uq_stamps_visit").on(t.visitId), // RN-01, RN-05: un sello por visita
    index("ix_stamps_balance")
      .on(t.customerId, t.merchantId, t.expiresAt)
      .where(sql`redemption_id IS NULL`),
    index("ix_stamps_redemption").on(t.redemptionId).where(sql`redemption_id IS NOT NULL`),
    check("ck_stamps_expires_after_created", sql`expires_at > created_at`),
  ],
);
