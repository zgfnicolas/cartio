import type {
  MenuItemCatalogSort,
  MerchantFeaturedReward,
  PublicMenuItemMerchant,
} from '@cartio/shared';
import { ADJUSTED_SCORE_PRIOR_WEIGHT } from '@cartio/shared';
import {
  and,
  arrayContains,
  asc,
  desc,
  eq,
  exists,
  gte,
  inArray,
  isNull,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  menuCategories,
  menuItems,
  merchants,
  openingHours,
  rewards,
} from '../../db/schema/index.ts';
import { anyWordTsQuery, TRIGRAM_MIN_SIMILARITY, trigramSimilarity } from '../../db/text-search.ts';
import { normalizeSearchText } from '../../lib/search-text.ts';
import type { OpeningHourRange } from '../merchants/merchants-hours.rules.ts';
import type { MenuCatalogCursor } from './menu-catalog.rules.ts';

const MINUTES_PER_DAY = 24 * 60;
const MINUTES_PER_WEEK = 7 * MINUTES_PER_DAY;

// RN-15: promedio global C calculado exclusivamente sobre productos (igual que el asistente).
const productAverage = sql`(
  SELECT COALESCE(SUM(mi2.score_sum)::float8 / NULLIF(SUM(mi2.review_count), 0), 0)
  FROM menu_items AS mi2
)`;

const adjustedProductScore = sql<number>`(
  (${menuItems.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${productAverage})
  / (${menuItems.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int)
)::float8`;

function openAt(weekMinute: number): SQL {
  const start = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.opensAt}) / 60)::int)`;
  const rawEnd = sql`(${openingHours.dayOfWeek} * ${MINUTES_PER_DAY}::int + (EXTRACT(EPOCH FROM ${openingHours.closesAt}) / 60)::int)`;
  const end = sql`(CASE WHEN ${rawEnd} <= ${start} THEN ${rawEnd} + ${MINUTES_PER_DAY}::int ELSE ${rawEnd} END)`;
  const now = sql`${weekMinute}::int`;
  const nextWeek = sql`${weekMinute + MINUTES_PER_WEEK}::int`;
  return sql`((${now} >= ${start} AND ${now} < ${end}) OR (${nextWeek} >= ${start} AND ${nextWeek} < ${end}))`;
}

export type MenuCatalogFilters = {
  q?: string | undefined;
  merchantType?: PublicMenuItemMerchant['typeSlug'] | undefined;
  tag?: string | undefined;
  maxPriceCents?: number | undefined;
  openAtWeekMinute?: number | undefined;
  sort: MenuItemCatalogSort;
  cursor?: MenuCatalogCursor | undefined;
  limit: number;
};

export function createMenuCatalogRepository(db: Pick<Db, 'select'>) {
  return {
    async listAvailable(filters: MenuCatalogFilters) {
      // RN-24: solo comercios activos. RN-26: productos disponibles y no archivados.
      const conditions: SQL[] = [
        eq(merchants.active, true),
        isNull(menuItems.archivedAt),
        eq(menuItems.available, true),
      ];

      if (filters.merchantType !== undefined) {
        conditions.push(eq(merchants.typeSlug, filters.merchantType));
      }
      if (filters.tag !== undefined) {
        conditions.push(arrayContains(menuItems.tags, [filters.tag]));
      }
      if (filters.maxPriceCents !== undefined) {
        conditions.push(lte(menuItems.priceCents, filters.maxPriceCents));
      }
      if (filters.openAtWeekMinute !== undefined) {
        conditions.push(
          exists(
            db
              .select({ one: sql`1` })
              .from(openingHours)
              .where(
                and(eq(openingHours.merchantId, merchants.id), openAt(filters.openAtWeekMinute)),
              ),
          ),
        );
      }

      if (filters.q !== undefined) {
        const normalized = normalizeSearchText(filters.q);
        if (normalized.length === 0) {
          conditions.push(sql`false`);
        } else {
          const tsQuery = anyWordTsQuery(normalized);
          const similarity = sql<number>`GREATEST(
            ${trigramSimilarity(normalized, sql`${menuItems.name}`)},
            ${trigramSimilarity(normalized, sql`${menuCategories.name}`)}
          )`;
          const pattern = `%${normalized.replace(/[%_\\]/g, '\\$&')}%`;
          conditions.push(
            sql`(
              ${menuItems.searchTsv} @@ ${tsQuery}
              OR ${menuCategories.searchTsv} @@ ${tsQuery}
              OR ${gte(similarity, TRIGRAM_MIN_SIMILARITY)}
              OR f_unaccent(lower(${menuItems.name})) LIKE ${pattern} ESCAPE '\\'
              OR f_unaccent(lower(${menuCategories.name})) LIKE ${pattern} ESCAPE '\\'
            )`,
          );
        }
      }

      if (filters.cursor) {
        const { adjustedScore: lastScore, priceCents: lastPrice, id: lastId } = filters.cursor;
        if (filters.sort === 'price_asc') {
          conditions.push(
            sql`(
              ${menuItems.priceCents} > ${lastPrice}::int
              OR (${menuItems.priceCents} = ${lastPrice}::int AND ${adjustedProductScore} < ${lastScore}::float8)
              OR (${menuItems.priceCents} = ${lastPrice}::int AND ${adjustedProductScore} = ${lastScore}::float8 AND ${menuItems.id} > ${lastId}::uuid)
            )`,
          );
        } else if (filters.sort === 'price_desc') {
          conditions.push(
            sql`(
              ${menuItems.priceCents} < ${lastPrice}::int
              OR (${menuItems.priceCents} = ${lastPrice}::int AND ${adjustedProductScore} < ${lastScore}::float8)
              OR (${menuItems.priceCents} = ${lastPrice}::int AND ${adjustedProductScore} = ${lastScore}::float8 AND ${menuItems.id} > ${lastId}::uuid)
            )`,
          );
        } else {
          conditions.push(
            sql`(
              ${adjustedProductScore} < ${lastScore}::float8
              OR (${adjustedProductScore} = ${lastScore}::float8 AND ${menuItems.id} > ${lastId}::uuid)
            )`,
          );
        }
      }

      const orderBy =
        filters.sort === 'price_asc'
          ? [asc(menuItems.priceCents), desc(adjustedProductScore), asc(menuItems.id)]
          : filters.sort === 'price_desc'
            ? [desc(menuItems.priceCents), desc(adjustedProductScore), asc(menuItems.id)]
            : [desc(adjustedProductScore), asc(menuItems.id)];

      const rows = await db
        .select({
          id: menuItems.id,
          name: menuItems.name,
          description: menuItems.description,
          priceCents: menuItems.priceCents,
          photoPath: menuItems.photoUrl,
          tags: menuItems.tags,
          categoryName: menuCategories.name,
          scoreSum: menuItems.scoreSum,
          reviewCount: menuItems.reviewCount,
          adjustedScore: adjustedProductScore.mapWith(Number),
          merchantId: merchants.id,
          merchantSlug: merchants.slug,
          merchantName: merchants.name,
          merchantTypeSlug: merchants.typeSlug,
          merchantAddress: merchants.address,
          merchantPriceRange: merchants.priceRange,
          merchantLogoPath: merchants.logoUrl,
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
        .where(and(...conditions))
        .orderBy(...orderBy)
        .limit(filters.limit + 1);

      if (rows.length === 0) return [];

      const merchantIds = [...new Set(rows.map((row) => row.merchantId))];
      const [hoursRows, rewardRows] = await Promise.all([
        db
          .select({
            merchantId: openingHours.merchantId,
            dayOfWeek: openingHours.dayOfWeek,
            opensAt: openingHours.opensAt,
            closesAt: openingHours.closesAt,
          })
          .from(openingHours)
          .where(inArray(openingHours.merchantId, merchantIds)),
        db
          .select({
            merchantId: rewards.merchantId,
            name: rewards.name,
            stampCost: rewards.stampCost,
          })
          .from(rewards)
          .innerJoin(
            menuItems,
            and(eq(menuItems.id, rewards.menuItemId), eq(menuItems.merchantId, rewards.merchantId)),
          )
          .where(
            and(
              inArray(rewards.merchantId, merchantIds),
              eq(rewards.active, true),
              isNull(menuItems.archivedAt),
            ),
          )
          .orderBy(asc(rewards.stampCost), asc(rewards.createdAt), asc(rewards.id)),
      ]);

      const hoursByMerchant = new Map<string, OpeningHourRange[]>();
      for (const { merchantId, ...range } of hoursRows) {
        const list = hoursByMerchant.get(merchantId);
        if (list) list.push(range);
        else hoursByMerchant.set(merchantId, [range]);
      }

      const rewardsByMerchant = new Map<string, MerchantFeaturedReward>();
      for (const { merchantId, name, stampCost } of rewardRows) {
        if (!rewardsByMerchant.has(merchantId)) {
          rewardsByMerchant.set(merchantId, { name, stampCost });
        }
      }

      return rows.map((row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.merchantId) ?? [],
        featuredReward: rewardsByMerchant.get(row.merchantId) ?? null,
      }));
    },
  };
}

export type MenuCatalogRepository = ReturnType<typeof createMenuCatalogRepository>;
