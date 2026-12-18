import type { MerchantLocation } from '@cartio/shared';
import { and, asc, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import {
  buildActiveMerchantFilterConditions,
  loadFeaturedRewardsByMerchant,
  loadOpeningHoursByMerchant,
  type MerchantCatalogFilters,
} from './merchants-listing-filters.repository.ts';
import type { MerchantNearbyCursor } from './merchants-nearby.rules.ts';

export type MerchantNearbyFilters = MerchantCatalogFilters & {
  location: MerchantLocation;
  radiusMeters: number;
  cursor?: MerchantNearbyCursor | undefined;
  limit: number;
};

export function buildFindNearbyQuery(db: Db, filters: MerchantNearbyFilters) {
  const origin = sql`ST_SetSRID(ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}), 4326)::geography`;
  // La expresión exacta de `ix_merchants_location_geography` habilita el orden KNN por índice.
  const distanceKnn = sql`(${merchants.location}::geography) <-> ${origin}`;

  const conditions = [
    ...buildActiveMerchantFilterConditions(db, filters),
    sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
  ];

  if (filters.cursor) {
    const { distanceMetersExact, id } = filters.cursor;
    conditions.push(
      sql`(${distanceKnn} > ${distanceMetersExact}::float8 OR (${distanceKnn} = ${distanceMetersExact}::float8 AND ${merchants.id} > ${id}::uuid))`,
    );
  }

  return db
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
      distanceMeters:
        sql<number>`round(ST_Distance((${merchants.location}::geography), ${origin}))::int`.mapWith(
          Number,
        ),
      distanceMetersExact: sql<number>`${distanceKnn}`.mapWith(Number),
    })
    .from(merchants)
    .where(and(...conditions))
    .orderBy(distanceKnn, asc(merchants.id))
    .limit(filters.limit + 1);
}

export function createMerchantNearbyRepository(db: Db) {
  return {
    async findNearby(filters: MerchantNearbyFilters) {
      const rows = await buildFindNearbyQuery(db, filters);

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

export type MerchantNearbyRepository = ReturnType<typeof createMerchantNearbyRepository>;
