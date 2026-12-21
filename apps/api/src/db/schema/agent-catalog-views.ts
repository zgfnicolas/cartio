import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgView,
  smallint,
  text,
  uuid,
} from 'drizzle-orm/pg-core';

// Vistas SQL sin crons para el catálogo completo del agente (#325, D11). En SQL delegan en
// `merchant_insights_for_redaction(1)` y `menu_item_insights_for_redaction(1)` con `security_invoker = true`.
// ADVERTENCIA (RN-42): estas vistas fijan `p_redaction_version = 1` para inspección SQL manual;
// NO deben consultarse directamente desde código de aplicación (`assistant-catalog.repository.ts`
// invoca las funciones parametrizadas con `REDACTION_VERSION`), y si `REDACTION_VERSION` aumenta en
// `@cartio/shared`, una migración nueva debe recrear ambas vistas con la versión actualizada.
// No se re-exporta desde `schema/index.ts` ni entra en `drizzle-kit`: queda solo como referencia tipada con `.existing()`.
export const merchantInsightsView = pgView('merchant_insights', {
  merchantId: uuid('merchant_id').notNull(),
  publishedReviewCount: integer('published_review_count').notNull(),
  recentReviews90d: integer('recent_reviews_90d').notNull(),
  foodAvg: doublePrecision('food_avg'),
  serviceAvg: doublePrecision('service_avg'),
  ambienceAvg: doublePrecision('ambience_avg'),
  cleanlinessAvg: doublePrecision('cleanliness_avg'),
  valueForMoneyAvg: doublePrecision('value_for_money_avg'),
  wouldReturnRate: doublePrecision('would_return_rate'),
  reviewTagCounts: jsonb('review_tag_counts').$type<Record<string, number>>().notNull(),
  occasionCounts: jsonb('occasion_counts').$type<Record<string, number>>().notNull(),
  mealTimeCounts: jsonb('meal_time_counts').$type<Record<string, number>>().notNull(),
  serviceModeCounts: jsonb('service_mode_counts').$type<Record<string, number>>().notNull(),
  medianSpendPerPersonCents: integer('median_spend_per_person_cents'),
  typicalWaitTime: text('typical_wait_time'),
  minPriceCents: integer('min_price_cents'),
  medianPriceCents: integer('median_price_cents'),
  maxPriceCents: integer('max_price_cents'),
  dietaryTagCounts: jsonb('dietary_tag_counts').$type<Record<string, number>>().notNull(),
  categories: text('categories').array().notNull(),
  activeRewardsCount: integer('active_rewards_count').notNull(),
  cheapestRewardMenuItemId: uuid('cheapest_reward_menu_item_id'),
  cheapestRewardName: text('cheapest_reward_name'),
  cheapestRewardStampCost: smallint('cheapest_reward_stamp_cost'),
}).existing();

export const menuItemInsightsView = pgView('menu_item_insights', {
  menuItemId: uuid('menu_item_id').notNull(),
  merchantId: uuid('merchant_id').notNull(),
  tags: text('tags').array().notNull(),
  available: boolean('available').notNull(),
  priceCents: integer('price_cents').notNull(),
  scoreSum: integer('score_sum').notNull(),
  reviewCount: integer('review_count').notNull(),
  adjustedScore: doublePrecision('adjusted_score').notNull(),
  recommendRate: doublePrecision('recommend_rate'),
  recentCommentsRedacted: text('recent_comments_redacted').array().notNull(),
}).existing();
