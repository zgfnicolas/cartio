import { MIN_REVIEWS_FOR_SCORE } from '@cartio/shared';
import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import {
  loadFeaturedRewardsByMerchant,
  loadOpeningHoursByMerchant,
} from './merchants-listing-filters.repository.ts';
import { adjustedScore } from './merchants-listing.repository.ts';

export function createMerchantHighlightsRepository(db: Db) {
  return {
    // RN-47: primero los que tienen Puntuación visible; los "Nuevo" solo completan.
    async listHighlights(limit: number) {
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
        })
        .from(merchants)
        .where(eq(merchants.active, true)) // RN-24
        // RN-15: Puntaje ajustado.
        .orderBy(
          sql`(${merchants.reviewCount} >= ${MIN_REVIEWS_FOR_SCORE}::int) DESC`,
          sql`${adjustedScore} DESC`,
          asc(merchants.id),
        )
        .limit(limit);

      const merchantIds = rows.map((row) => row.id);
      if (merchantIds.length === 0) return [];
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

export type MerchantHighlightsRepository = ReturnType<typeof createMerchantHighlightsRepository>;
