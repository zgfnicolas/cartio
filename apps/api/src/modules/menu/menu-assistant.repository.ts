import type { MerchantLocation } from '@cartio/shared';
import { ADJUSTED_SCORE_PRIOR_WEIGHT } from '@cartio/shared';
import { and, cosineDistance, eq, isNotNull, isNull, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { menuCategories, menuItems, merchants } from '../../db/schema/index.ts';

export type MenuAssistantSearchFilters = {
  embedding: number[];
  maxPriceCents?: number;
  location?: MerchantLocation;
  radiusMeters: number;
  candidateLimit: number;
};

export type MenuAssistantCandidate = {
  menuItemId: string;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  name: string;
  description: string | null;
  priceCents: number;
  scoreSum: number;
  reviewCount: number;
  adjustedScore: number;
  cosineDistance: number;
  distanceMeters?: number;
};

export type MenuAssistantMenuItem = {
  menuItemId: string;
  categoryName: string;
  name: string;
  description: string | null;
  priceCents: number;
  scoreSum: number;
  reviewCount: number;
  adjustedScore: number;
};

const productAverage = sql`(
  SELECT COALESCE(SUM(mi.score_sum)::float8 / NULLIF(SUM(mi.review_count), 0), 0)
  FROM menu_items AS mi
)`;

const adjustedProductScore = sql<number>`(
  (${menuItems.scoreSum} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int * ${productAverage})
  / (${menuItems.reviewCount} + ${ADJUSTED_SCORE_PRIOR_WEIGHT}::int)
)::float8`;

export function createMenuAssistantRepository(db: Pick<Db, 'select'>) {
  return {
    async findAvailableCandidates(
      filters: MenuAssistantSearchFilters,
    ): Promise<MenuAssistantCandidate[]> {
      const conditions = [
        eq(merchants.active, true),
        isNull(menuItems.archivedAt),
        eq(menuItems.available, true),
        isNotNull(menuItems.embedding),
      ];
      if (filters.maxPriceCents !== undefined) {
        conditions.push(lte(menuItems.priceCents, filters.maxPriceCents));
      }

      const origin = filters.location
        ? sql`ST_SetSRID(
            ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}),
            4326
          )::geography`
        : undefined;
      if (origin) {
        conditions.push(
          sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
        );
      }

      const distance = cosineDistance(menuItems.embedding, filters.embedding).mapWith(Number);
      const rows = await db
        .select({
          menuItemId: menuItems.id,
          merchantId: merchants.id,
          merchantSlug: merchants.slug,
          merchantName: merchants.name,
          name: menuItems.name,
          description: menuItems.description,
          priceCents: menuItems.priceCents,
          scoreSum: menuItems.scoreSum,
          reviewCount: menuItems.reviewCount,
          adjustedScore: adjustedProductScore.mapWith(Number),
          cosineDistance: distance,
          ...(origin && {
            distanceMeters: sql<number>`
              round(ST_Distance((${merchants.location}::geography), ${origin}))::int
            `.mapWith(Number),
          }),
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .where(and(...conditions))
        .orderBy(distance)
        .limit(filters.candidateLimit);

      return rows;
    },

    async findAvailableByMerchant(
      merchantId: string,
      limit: number,
    ): Promise<MenuAssistantMenuItem[]> {
      return db
        .select({
          menuItemId: menuItems.id,
          categoryName: menuCategories.name,
          name: menuItems.name,
          description: menuItems.description,
          priceCents: menuItems.priceCents,
          scoreSum: menuItems.scoreSum,
          reviewCount: menuItems.reviewCount,
          adjustedScore: adjustedProductScore.mapWith(Number),
        })
        .from(menuItems)
        .innerJoin(merchants, eq(merchants.id, menuItems.merchantId))
        .innerJoin(menuCategories, eq(menuCategories.id, menuItems.categoryId))
        .where(
          and(
            eq(merchants.id, merchantId),
            eq(merchants.active, true),
            isNull(menuItems.archivedAt),
            eq(menuItems.available, true),
          ),
        )
        .orderBy(menuCategories.sortOrder, menuItems.sortOrder, menuItems.id)
        .limit(limit);
    },
  };
}

export type MenuAssistantRepository = ReturnType<typeof createMenuAssistantRepository>;
