import { and, asc, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import {
  buildActiveMerchantFilterConditions,
  loadFeaturedRewardsByMerchant,
  loadOpeningHoursByMerchant,
  type MerchantCatalogFilters,
} from './merchants-listing-filters.repository.ts';
import type { MerchantListCursor } from './merchants-listing.rules.ts';
import { ADJUSTED_SCORE_PRIOR_WEIGHT } from './merchants-score.rules.ts';

export type MerchantListFilters = MerchantCatalogFilters & {
  cursor?: MerchantListCursor | undefined;
  limit: number;
};

// RN-15: C de comercios, solo con la suma y la cantidad cacheadas en `merchants` (nunca productos).
// Es un texto fijo sin datos del usuario: PostgreSQL lo evalúa una sola vez por consulta.
const merchantAverage = sql`(SELECT COALESCE(SUM(m2.score_sum)::float8 / NULLIF(SUM(m2.review_count), 0), 0) FROM merchants AS m2)`;

// RN-15: (suma + m·C) / (cantidad + m), en float8 para que el cursor compare el mismo valor exacto.
export const adjustedScore = sql<number>`((${merchants.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${merchantAverage}) / (${merchants.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int))::float8`;

export function createMerchantListingRepository(db: Db) {
  return {
    async listActive(filters: MerchantListFilters) {
      const conditions = buildActiveMerchantFilterConditions(db, filters);
      if (filters.cursor) {
        const { adjustedScore: lastScore, id } = filters.cursor;
        conditions.push(
          sql`(${adjustedScore} < ${lastScore}::float8 OR (${adjustedScore} = ${lastScore}::float8 AND ${merchants.id} > ${id}::uuid))`,
        );
      }

      const rows = await db
        .select({
          id: merchants.id,
          slug: merchants.slug,
          name: merchants.name,
          typeSlug: merchants.typeSlug,
          address: merchants.address,
          priceRange: merchants.priceRange,
          logoPath: merchants.logoUrl,
          coverPath: merchants.coverUrl,
          scoreSum: merchants.scoreSum,
          reviewCount: merchants.reviewCount,
          adjustedScore: adjustedScore.mapWith(Number),
        })
        .from(merchants)
        .where(and(...conditions))
        .orderBy(sql`${adjustedScore} DESC`, asc(merchants.id))
        .limit(filters.limit + 1);

      if (rows.length === 0) return [];

      const merchantIds = rows.map((row) => row.id);
      const [hoursByMerchant, featuredRewardsByMerchant] = await Promise.all([
        loadOpeningHoursByMerchant(db, merchantIds),
        loadFeaturedRewardsByMerchant(db, merchantIds),
      ]);

      return rows.map((row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.id) ?? [],
        featuredReward: featuredRewardsByMerchant.get(row.id) ?? null,
      }));
    },
  };
}

export type MerchantListingRepository = ReturnType<typeof createMerchantListingRepository>;
