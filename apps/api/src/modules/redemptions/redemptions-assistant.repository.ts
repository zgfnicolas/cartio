import { ADJUSTED_SCORE_PRIOR_WEIGHT } from '@cartio/shared';
import { and, asc, eq, gte, inArray, isNull, lte, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuCategories, menuItems, merchants, rewards, stamps } from '../../db/schema/index.ts';
import {
  anyWordTsQuery,
  TRIGRAM_MIN_SIMILARITY,
  trigramSimilarity,
  unaccentLower,
} from '../../db/text-search.ts';
import { availableStampAt } from './redemptions-balance.repository.ts';

export type RedemptionsAssistantRewardsFilters = {
  text?: string;
  merchantId?: string;
  merchantIds?: readonly string[];
  merchantTypes?: readonly string[];
  maxStampCost?: number;
  limit: number;
};

/** Tope de cartones que se leen por cliente (#334): una persona no junta tantos comercios. */
export const CUSTOMER_STAMP_CARDS_LIMIT = 50;

export type CustomerStampCardsQuery = {
  customerId: string;
  /** El mismo instante para todos los sellos (RN-06, RN-25). */
  at: Date;
  /** Los sellos vigentes que vencen hasta este instante cuentan como "por vencer". */
  expiringBefore: Date;
  merchantId?: string | undefined;
};

export type CustomerStampCardRow = {
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  merchantTypeSlug: string;
  balance: number;
  expiringSoon: number;
  nextExpirationAt: Date | null;
  rewards: { rewardId: string; name: string; stampCost: number }[];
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

    /**
     * Comercios activos donde el cliente tiene al menos un sello vigente (#334, RN-06, RN-24): una sola
     * consulta de ids, sin armar cartones ni recompensas y sin tope (lo acota la cantidad de comercios).
     */
    async findCustomerStampMerchantIds(customerId: string, at: Date): Promise<string[]> {
      const rows = await db
        .select({ merchantId: stamps.merchantId })
        .from(stamps)
        .innerJoin(merchants, eq(merchants.id, stamps.merchantId))
        .where(
          and(eq(stamps.customerId, customerId), eq(merchants.active, true), availableStampAt(at)),
        )
        .groupBy(stamps.merchantId)
        .orderBy(asc(stamps.merchantId));
      return rows.map((row) => row.merchantId);
    },

    /**
     * Cartones del propio cliente con sellos vigentes (#334, RN-06, RN-25) en comercios activos (RN-24),
     * con sus recompensas activas. Dos consultas para no multiplicar filas por recompensa. El id del
     * cliente es siempre un parámetro del servidor; ningún dato de otra persona entra en el resultado.
     */
    async findCustomerStampCards(query: CustomerStampCardsQuery): Promise<CustomerStampCardRow[]> {
      const available = availableStampAt(query.at);
      const expiringBefore = query.expiringBefore.toISOString();
      const balance = sql`count(*) filter (where ${available})`;
      const cards = await db
        .select({
          merchantId: merchants.id,
          merchantSlug: merchants.slug,
          merchantName: merchants.name,
          merchantTypeSlug: merchants.typeSlug,
          balance: balance.mapWith(Number),
          expiringSoon:
            sql`count(*) filter (where ${available} and ${stamps.expiresAt} <= ${expiringBefore}::timestamptz)`.mapWith(
              Number,
            ),
          nextExpirationAt: sql`min(${stamps.expiresAt}) filter (where ${available})`.mapWith(
            stamps.expiresAt,
          ),
        })
        .from(stamps)
        .innerJoin(merchants, eq(merchants.id, stamps.merchantId))
        .where(
          and(
            eq(stamps.customerId, query.customerId),
            eq(merchants.active, true),
            ...(query.merchantId === undefined ? [] : [eq(stamps.merchantId, query.merchantId)]),
          ),
        )
        .groupBy(merchants.id)
        // Un cartón sin sellos vigentes no sirve para "me falta poco" ni para "se me vencen".
        .having(sql`${balance} > 0`)
        .orderBy(asc(merchants.id))
        .limit(CUSTOMER_STAMP_CARDS_LIMIT);
      if (cards.length === 0) return [];

      const rewardRows = await db
        .select({
          merchantId: rewards.merchantId,
          rewardId: rewards.id,
          name: rewards.name,
          stampCost: rewards.stampCost,
        })
        .from(rewards)
        .where(
          and(
            eq(rewards.active, true),
            inArray(
              rewards.merchantId,
              cards.map((card) => card.merchantId),
            ),
          ),
        )
        .orderBy(asc(rewards.stampCost), asc(rewards.id));
      return cards.map((card) => ({
        ...card,
        rewards: rewardRows
          .filter((reward) => reward.merchantId === card.merchantId)
          .map(({ rewardId, name, stampCost }) => ({ rewardId, name, stampCost })),
      }));
    },
  };
}

export type RedemptionsAssistantRepository = ReturnType<
  typeof createRedemptionsAssistantRepository
>;
