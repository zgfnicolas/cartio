import type { MerchantLocation } from '@cartio/shared';
import { and, asc, eq, ilike, or, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchants } from '../../db/schema/index.ts';
import {
  buildActiveMerchantFilterConditions,
  loadOpeningHoursByMerchant,
} from './merchants-listing-filters.repository.ts';
import { adjustedScore } from './merchants-listing.repository.ts';

export type MerchantAssistantSearchFilters = {
  query?: string;
  type?: string;
  openAtWeekMinute?: number;
  location?: MerchantLocation;
  radiusMeters: number;
  limit: number;
  candidateLimit: number;
};

const publicSummaryColumns = {
  merchantId: merchants.id,
  slug: merchants.slug,
  name: merchants.name,
  typeSlug: merchants.typeSlug,
  description: merchants.description,
  address: merchants.address,
  priceRange: merchants.priceRange,
  services: merchants.services,
  paymentMethods: merchants.paymentMethods,
  scoreSum: merchants.scoreSum,
  reviewCount: merchants.reviewCount,
  adjustedScore: adjustedScore.mapWith(Number),
};

function escapeLikeQuery(query: string) {
  return query.replace(/[\\%_]/g, '\\$&');
}

export function createMerchantAssistantRepository(db: Db) {
  return {
    async searchActive(filters: MerchantAssistantSearchFilters) {
      const conditions: SQL[] = buildActiveMerchantFilterConditions(db, {
        type: filters.type,
        openAtWeekMinute: filters.openAtWeekMinute,
      });
      if (filters.query !== undefined) {
        const pattern = `%${escapeLikeQuery(filters.query)}%`;
        const nameMatch = or(ilike(merchants.name, pattern), ilike(merchants.description, pattern));
        if (nameMatch) conditions.push(nameMatch);
      }

      const origin = filters.location
        ? sql`ST_SetSRID(ST_MakePoint(${filters.location.longitude}, ${filters.location.latitude}), 4326)::geography`
        : undefined;
      const distanceKnn = origin
        ? sql`(${merchants.location}::geography) <-> ${origin}`
        : undefined;
      if (origin) {
        conditions.push(
          sql`ST_DWithin((${merchants.location}::geography), ${origin}, ${filters.radiusMeters})`,
        );
      }

      const query = db
        .select({
          ...publicSummaryColumns,
          ...(origin && {
            distanceMeters: sql<number>`
              round(ST_Distance((${merchants.location}::geography), ${origin}))::int
            `.mapWith(Number),
          }),
        })
        .from(merchants)
        .where(and(...conditions));
      const rows = distanceKnn
        ? await query.orderBy(distanceKnn).limit(filters.candidateLimit)
        : await query.orderBy(sql`${adjustedScore} DESC`, asc(merchants.id)).limit(filters.limit);

      if (rows.length === 0) return [];

      const hoursByMerchant = await loadOpeningHoursByMerchant(
        db,
        rows.map((row) => row.merchantId),
      );
      return rows.map((row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.merchantId) ?? [],
      }));
    },

    async findPublicSummaryById(merchantId: string) {
      const [row] = await db
        .select(publicSummaryColumns)
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));
      if (!row) return undefined;

      const hoursByMerchant = await loadOpeningHoursByMerchant(db, [row.merchantId]);
      return { ...row, openingHours: hoursByMerchant.get(row.merchantId) ?? [] };
    },
  };
}

export type MerchantAssistantRepository = ReturnType<typeof createMerchantAssistantRepository>;
