import { sql } from 'drizzle-orm';
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, timestamptz, updatedAt } from './columns.ts';
import { userRole, verificationTokenType } from './enums.ts';

// Cuentas. Los roles por comercio (dueño, empleado) están en merchant_members.
export const users = pgTable(
  'users',
  {
    id: id(),
    email: text().notNull(),
    passwordHash: text().notNull(), // argon2id
    name: text().notNull(),
    photoUrl: text(),
    role: userRole().notNull().default('customer'),
    emailVerifiedAt: timestamptz(), // RN-22
    preferences: jsonb().notNull().default({}), // reservado; el MVP no lo usa
    termsAcceptedAt: timestamptz(), // términos y privacidad aceptados (RNF-09)
    deactivatedAt: timestamptz(), // baja del usuario (RN-23)
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: 'pk_users', columns: [t.id] }),
    uniqueIndex('uq_users_email').on(t.email),
    check('ck_users_email_format', sql`email = lower(email) AND position('@' IN email) > 1`),
    check('ck_users_name_length', sql`char_length(name) BETWEEN 1 AND 80`),
  ],
);

// Refresh tokens hasheados. Uno ya usado que vuelve a llegar revoca toda la familia.
export const sessions = pgTable(
  'sessions',
  {
    id: id(),
    userId: uuid().notNull(),
    familyId: uuid().notNull(), // todas las rotaciones de un mismo login
    refreshTokenHash: text().notNull(),
    createdAt: createdAt(),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(), // se rotó: reusarla revoca la familia
    revokedAt: timestamptz(),
    userAgent: text(),
  },
  (t) => [
    primaryKey({ name: 'pk_sessions', columns: [t.id] }),
    foreignKey({
      name: 'fk_sessions_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    unique('uq_sessions_refresh_token_hash').on(t.refreshTokenHash),
    index('ix_sessions_user').on(t.userId),
    index('ix_sessions_family').on(t.familyId),
    check('ck_sessions_expires_after_created', sql`expires_at > created_at`),
  ],
);

// Tokens de un solo uso para verificar el email (24 h) y recuperar la contraseña (1 h).
export const verificationTokens = pgTable(
  'verification_tokens',
  {
    id: id(),
    userId: uuid().notNull(),
    type: verificationTokenType().notNull(),
    tokenHash: text().notNull(),
    createdAt: createdAt(),
    expiresAt: timestamptz().notNull(),
    usedAt: timestamptz(),
  },
  (t) => [
    primaryKey({ name: 'pk_verification_tokens', columns: [t.id] }),
    foreignKey({
      name: 'fk_verification_tokens_user',
      columns: [t.userId],
      foreignColumns: [users.id],
    }).onDelete('cascade'),
    unique('uq_verification_tokens_token_hash').on(t.tokenHash),
    index('ix_verification_tokens_user_type').on(t.userId, t.type),
  ],
);
