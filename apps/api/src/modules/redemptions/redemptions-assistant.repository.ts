import { ADJUSTED_SCORE_PRIOR_WEIGHT } from '@cartio/shared';
import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuCategories, menuItems, merchants, rewards } from '../../db/schema/index.ts';
import {
  anyWordTsQuery,
  TRIGRAM_MIN_SIMILARITY,
  trigramSimilarity,
  unaccentLower,
} from '../../db/text-search.ts';

export type RedemptionsAssistantRewardsFilters = {
  text?: string;
  merchantId?: string;
  merchantIds?: readonly string[];
  merchantTypes?: readonly string[];
  maxStampCost?: number;
  limit: number;
};

export type RedemptionsAssistantRewardRow = {
  rewardId: string;
  name: string;
  description: string | null;
  stampCost: number;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  merchantTypeSlug: string;
  menuItemId: string;
  menuItemName: string;
  menuItemPriceCents: number;
  menuItemScoreSum: number;
  menuItemReviewCount: number;
  menuItemAdjustedScore: number;
  categoryName: string;
};

const productAverage = sql`(
  SELECT COALESCE(SUM(mi.score_sum)::float8 / NULLIF(SUM(mi.review_count), 0), 0)
  FROM menu_items AS mi
)`;

const adjustedProductScore = sql<number>`(
  (${menuItems.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${productAverage})
  / (${menuItems.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int)
)::float8`;

/**
 * Lectura de solo inventario de recompensas activas para el asistente de IA (`#332`).
 * Respeta visibilidad obligatoria `RN-24`, `RN-26` y `RN-30` (recompensa activa, comercio
 * activo y producto del menú no archivado).
 */
export function createRedemptionsAssistantRepository(db: Pick<Db, 'select'>) {
  return {
    async findActiveRewards(
      filters: RedemptionsAssistantRewardsFilters,
    ): Promise<RedemptionsAssistantRewardRow[]> {
      const conditions: SQL[] = [
        eq(rewards.active, true),
        eq(merchants.active, true),
        isNull(menuItems.archivedAt),
      ];

      if (filters.merchantId !== undefined) {
        conditions.push(eq(rewards.merchantId, filters.merchantId));
      }
      if (filters.merchantIds !== undefined) {
        conditions.push(
          filters.merchantIds.length > 0
            ? inArray(rewards.merchantId, [...filters.merchantIds])
            : sql`false`,
        );
      }
      if (filters.merchantTypes?.length) {
        conditions.push(inArray(merchants.typeSlug, [...filters.merchantTypes]));
      }
      if (filters.maxStampCost !== undefined) {
        conditions.push(lte(rewards.stampCost, filters.maxStampCost));
      }
      if (filters.text && filters.text.length > 0) {
        const tsQuery = anyWordTsQuery(filters.text);
        const similarity = sql<number>`GREATEST(
          ${trigramSimilarity(filters.text, sql`${rewards.name}`)},
          ${trigramSimilarity(filters.text, sql`${menuItems.name}`)},
          ${trigramSimilarity(filters.text, sql`${menuCategories.name}`)}
        )`;
        conditions.push(
          sql`(
            ${menuItems.searchTsv} @@ ${tsQuery}
            OR ${menuCategories.searchTsv} @@ ${tsQuery}
            OR strpos(${unaccentLower(sql`${rewards.name}`)}, ${filters.text}) > 0
            OR ${gte(similarity, TRIGRAM_MIN_SIMILARITY)}
          )`,
        );
      }

      return db
        .select({
          rewardId: rewards.id,
          name: rewards.name,
          description: rewards.description,
          stampCost: rewards.stampCost,
          merchantId: merchants.id,
          merchantSlug: merchants.slug,
          merchantName: merchants.name,
          merchantTypeSlug: merchants.typeSlug,
          menuItemId: menuItems.id,
          menuItemName: menuItems.name,
          menuItemPriceCents: menuItems.priceCents,
          menuItemScoreSum: menuItems.scoreSum,
          menuItemReviewCount: menuItems.reviewCount,
          menuItemAdjustedScore: adjustedProductScore.mapWith(Number),
          categoryName: menuCategories.name,
        })
        .from(rewards)
        .innerJoin(merchants, eq(merchants.id, rewards.merchantId))
        .innerJoin(menuItems, eq(menuItems.id, rewards.menuItemId))
        .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
        .where(and(...conditions))
        .orderBy(asc(rewards.stampCost), asc(rewards.id))
        .limit(filters.limit);
    },
  };
}

export type RedemptionsAssistantRepository = ReturnType<
  typeof createRedemptionsAssistantRepository
>;
