import { and, asc, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import {
  buildActiveMerchantFilterConditions,
  loadOpeningHoursByMerchant,
  type MerchantCatalogFilters,
} from './merchants-listing-filters.repository.ts';
import { adjustedScore } from './merchants-listing.repository.ts';

export type MerchantMapBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

export type MerchantMapFilters = MerchantCatalogFilters & {
  bounds: MerchantMapBounds;
  limit: number;
};

export function buildFindInViewportQuery(db: Db, filters: MerchantMapFilters) {
  const { west, south, east, north } = filters.bounds;
  const conditions = [
    // RN-24: excluye comercios desactivados.
    ...buildActiveMerchantFilterConditions(db, filters),
    // Usa el operador `&&` y ST_MakeEnvelope (PostGIS 3.3+) para aprovechar `ix_merchants_location`.
    sql`${merchants.location} && ST_MakeEnvelope(${west}, ${south}, ${east}, ${north}, 4326)`,
  ];

  return (
    db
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
        location: merchants.location,
      })
      .from(merchants)
      .where(and(...conditions))
      // RN-15: ordena por Puntaje ajustado descendente con desempate estable por id.
      .orderBy(sql`${adjustedScore} DESC`, asc(merchants.id))
      .limit(filters.limit + 1)
  );
}

export function createMerchantMapRepository(db: Db) {
  return {
    async findInViewport(filters: MerchantMapFilters) {
      const rows = await buildFindInViewportQuery(db, filters);

      if (rows.length === 0) return [];

      const hoursByMerchant = await loadOpeningHoursByMerchant(
        db,
        rows.map((row) => row.id),
      );

      return rows.map((row) => ({ ...row, openingHours: hoursByMerchant.get(row.id) ?? [] }));
    },
  };
}

export type MerchantMapRepository = ReturnType<typeof createMerchantMapRepository>;
