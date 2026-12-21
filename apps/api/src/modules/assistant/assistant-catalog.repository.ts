import { AGENT_CATALOG_MAX_VOCABULARY_ITEMS, REDACTION_VERSION } from '@cartio/shared';
import { and, asc, eq, isNull, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuCategories, menuItems, merchants, places } from '../../db/schema/index.ts';
import type {
  MenuItemInsightRow,
  MerchantInsightRow,
  PlaceRow,
} from './assistant-catalog.rules.ts';

export type AssistantCatalogDb = Pick<Db, 'execute' | 'select' | 'selectDistinct'>;

export type FindMenuItemInsightsFilter = {
  merchantId?: string | undefined;
  menuItemIds?: readonly string[] | undefined;
};

export const MAX_MERCHANT_INSIGHTS_ROWS = 200;
export const MAX_MENU_ITEM_INSIGHTS_ROWS = 500;
const MAX_FILTER_IDS = 500;

function asString(value: unknown): string {
  if (typeof value === 'string') return value;
  throw new Error('Columna de texto inesperada en el catálogo del agente');
}

function asNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return asString(value);
}

function asInt(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) throw new Error('Columna entera inválida en el catálogo');
  return Math.trunc(numeric);
}

function asNullableInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return asInt(value);
}

function asNumber(value: unknown): number {
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(numeric)) throw new Error('Columna numérica inválida en el catálogo');
  return numeric;
}

function asNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  return asNumber(value);
}

function asBoolean(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  throw new Error('Columna booleana inválida en el catálogo');
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string');
}

function asRecordCounts(value: unknown): Record<string, number> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const counts: Record<string, number> = {};
  for (const [key, rawCount] of Object.entries(value)) {
    const count = Number(rawCount);
    if (Number.isFinite(count)) counts[key] = Math.trunc(count);
  }
  return counts;
}

function mapMerchantInsightRow(row: Readonly<Record<string, unknown>>): MerchantInsightRow {
  return {
    merchantId: asString(row.merchant_id),
    publishedReviewCount: asInt(row.published_review_count),
    recentReviews90d: asInt(row.recent_reviews_90d),
    foodAvg: asNullableNumber(row.food_avg),
    serviceAvg: asNullableNumber(row.service_avg),
    ambienceAvg: asNullableNumber(row.ambience_avg),
    cleanlinessAvg: asNullableNumber(row.cleanliness_avg),
    valueForMoneyAvg: asNullableNumber(row.value_for_money_avg),
    wouldReturnRate: asNullableNumber(row.would_return_rate),
    reviewTagCounts: asRecordCounts(row.review_tag_counts),
    occasionCounts: asRecordCounts(row.occasion_counts),
    mealTimeCounts: asRecordCounts(row.meal_time_counts),
    serviceModeCounts: asRecordCounts(row.service_mode_counts),
    medianSpendPerPersonCents: asNullableInt(row.median_spend_per_person_cents),
    typicalWaitTime: asNullableString(row.typical_wait_time),
    minPriceCents: asNullableInt(row.min_price_cents),
    medianPriceCents: asNullableInt(row.median_price_cents),
    maxPriceCents: asNullableInt(row.max_price_cents),
    dietaryTagCounts: asRecordCounts(row.dietary_tag_counts),
    categories: asStringArray(row.categories),
    activeRewardsCount: asInt(row.active_rewards_count),
    cheapestRewardMenuItemId: asNullableString(row.cheapest_reward_menu_item_id),
    cheapestRewardName: asNullableString(row.cheapest_reward_name),
    cheapestRewardStampCost: asNullableInt(row.cheapest_reward_stamp_cost),
  };
}

function mapMenuItemInsightRow(row: Readonly<Record<string, unknown>>): MenuItemInsightRow {
  return {
    menuItemId: asString(row.menu_item_id),
    merchantId: asString(row.merchant_id),
    tags: asStringArray(row.tags),
    available: asBoolean(row.available),
    priceCents: asInt(row.price_cents),
    scoreSum: asInt(row.score_sum),
    reviewCount: asInt(row.review_count),
    adjustedScore: asNumber(row.adjusted_score),
    recommendRate: asNullableNumber(row.recommend_rate),
    recentCommentsRedacted: asStringArray(row.recent_comments_redacted),
  };
}

function normalizeFilterIds(ids: readonly string[]): string[] {
  const unique = [...new Set(ids)];
  if (unique.length > MAX_FILTER_IDS) {
    throw new RangeError(`La consulta admite como máximo ${MAX_FILTER_IDS} identificadores`);
  }
  return unique;
}

function uuidListSql(ids: readonly string[]): SQL {
  return sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`, `,
  );
}

export function createAssistantCatalogRepository(db: AssistantCatalogDb) {
  return {
    async findMerchantInsights(merchantIds?: readonly string[]): Promise<MerchantInsightRow[]> {
      const normalizedIds = merchantIds !== undefined ? normalizeFilterIds(merchantIds) : undefined;
      if (normalizedIds !== undefined && normalizedIds.length === 0) return [];

      // RN-24, RN-26, RN-30 y RN-42: lee con REDACTION_VERSION vigente para fallar cerrado.
      const whereClause =
        normalizedIds !== undefined
          ? sql`WHERE merchant_id IN (${uuidListSql(normalizedIds)})`
          : sql``;
      const result = await db.execute(sql`
        SELECT
          merchant_id,
          published_review_count,
          recent_reviews_90d,
          food_avg,
          service_avg,
          ambience_avg,
          cleanliness_avg,
          value_for_money_avg,
          would_return_rate,
          review_tag_counts,
          occasion_counts,
          meal_time_counts,
          service_mode_counts,
          median_spend_per_person_cents,
          typical_wait_time,
          min_price_cents,
          median_price_cents,
          max_price_cents,
          dietary_tag_counts,
          categories,
          active_rewards_count,
          cheapest_reward_menu_item_id,
          cheapest_reward_name,
          cheapest_reward_stamp_cost
        FROM "merchant_insights_for_redaction"(${REDACTION_VERSION}::int)
        ${whereClause}
        ORDER BY merchant_id ASC
        LIMIT ${MAX_MERCHANT_INSIGHTS_ROWS + 1}
      `);

      return result.rows.map((row) => mapMerchantInsightRow(row));
    },

    async findMenuItemInsights(
      filter: FindMenuItemInsightsFilter = {},
    ): Promise<MenuItemInsightRow[]> {
      const normalizedItemIds =
        filter.menuItemIds !== undefined ? normalizeFilterIds(filter.menuItemIds) : undefined;
      if (normalizedItemIds !== undefined && normalizedItemIds.length === 0) return [];

      const conditions: SQL[] = [];
      if (filter.merchantId !== undefined) {
        conditions.push(sql`merchant_id = ${filter.merchantId}::uuid`);
      }
      if (normalizedItemIds !== undefined) {
        conditions.push(sql`menu_item_id IN (${uuidListSql(normalizedItemIds)})`);
      }

      const whereClause =
        conditions.length > 0 ? sql`WHERE ${sql.join(conditions, sql` AND `)}` : sql``;

      // RN-15, RN-24, RN-30 y RN-42: lee con REDACTION_VERSION vigente para fallar cerrado.
      const result = await db.execute(sql`
        SELECT
          menu_item_id,
          merchant_id,
          tags,
          available,
          price_cents,
          score_sum,
          review_count,
          adjusted_score,
          recommend_rate,
          recent_comments_redacted
        FROM "menu_item_insights_for_redaction"(${REDACTION_VERSION}::int)
        ${whereClause}
        ORDER BY adjusted_score DESC, menu_item_id ASC
        LIMIT ${MAX_MENU_ITEM_INSIGHTS_ROWS + 1}
      `);

      return result.rows.map((row) => mapMenuItemInsightRow(row));
    },

    async listPlaces(): Promise<PlaceRow[]> {
      return (
        db
          .select({
            id: places.id,
            slug: places.slug,
            name: places.name,
            aliases: places.aliases,
            center: places.center,
            radiusMeters: places.radiusMeters,
          })
          .from(places)
          .orderBy(asc(places.name))
          // Se lee +1 fila para que el servicio detecte si hubo recorte del tope (AGENT_CATALOG_MAX_VOCABULARY_ITEMS).
          .limit(AGENT_CATALOG_MAX_VOCABULARY_ITEMS + 1)
      );
    },

    async listActiveMenuCategoryNames(): Promise<string[]> {
      // RN-24 y RN-30: solo categorías de comercios activos con platos disponibles y no archivados.
      const rows = await db
        .selectDistinct({ name: menuCategories.name })
        .from(menuCategories)
        .innerJoin(menuItems, eq(menuItems.categoryId, menuCategories.id))
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .where(
          and(
            eq(merchants.active, true),
            isNull(menuItems.archivedAt),
            eq(menuItems.available, true),
          ),
        )
        .orderBy(asc(menuCategories.name))
        .limit(AGENT_CATALOG_MAX_VOCABULARY_ITEMS + 1);
      return rows.map((row) => row.name);
    },
  };
}

export type AssistantCatalogRepository = ReturnType<typeof createAssistantCatalogRepository>;
