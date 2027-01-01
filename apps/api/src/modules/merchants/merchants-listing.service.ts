import type { MerchantListQuery } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { isOpenNow, wallClockAt, type BusinessWallClock } from './merchants-hours.rules.ts';
import type { MerchantListingRepository } from './merchants-listing.repository.ts';
import { decodeMerchantListCursor, encodeMerchantListCursor } from './merchants-listing.rules.ts';
import { toScoreSummary } from './merchants-score.rules.ts';
import { toMerchantImages } from './merchants.service.ts';

export type MerchantCardRow = Omit<
  Awaited<ReturnType<MerchantListingRepository['listActive']>>[number],
  'adjustedScore'
>;

/** Arma la tarjeta pública del listado y de los destacados (RN-14, RN-41). */
export function toMerchantCard(
  row: MerchantCardRow,
  storage: Pick<ImageStorage, 'publicUrl'>,
  clock: BusinessWallClock,
) {
  const { id, slug, name, typeSlug, address, priceRange, logoPath, coverPath } = row;
  return {
    id,
    slug,
    name,
    typeSlug,
    address,
    priceRange,
    ...toMerchantImages({ logoPath, coverPath }, storage),
    ...toScoreSummary(row.scoreSum, row.reviewCount),
    openNow: isOpenNow(row.openingHours, clock),
    featuredReward: row.featuredReward,
  };
}

export type MerchantListingServiceDeps = {
  repository: Pick<MerchantListingRepository, 'listActive'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMerchantListingService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantListingServiceDeps) {
  return {
    // RN-15: comercios activos por Puntaje ajustado; el filtro y la tarjeta usan el mismo instante.
    async list(query: MerchantListQuery) {
      const cursor = query.cursor ? decodeMerchantListCursor(query.cursor) : undefined;
      const clock = wallClockAt(now(), timeZone);
      const rows = await repository.listActive({
        q: query.q,
        type: query.type,
        openAtWeekMinute: query.openNow ? clock.dayOfWeek * 24 * 60 + clock.minutes : undefined,
        minScore: query.minScore,
        priceRanges: query.priceRange,
        tags: query.tags,
        cursor,
        limit: query.limit,
      });

      const hasMore = rows.length > query.limit;
      const page = hasMore ? rows.slice(0, query.limit) : rows;
      const last = page.at(-1);
      return {
        // El Puntaje ajustado solo ordena y va en el cursor: la tarjeta muestra la Puntuación.
        items: page.map((row) => toMerchantCard(row, storage, clock)),
        nextCursor:
          hasMore && last
            ? encodeMerchantListCursor({ adjustedScore: last.adjustedScore, id: last.id })
            : null,
      };
    },
  };
}

export type MerchantListingService = ReturnType<typeof createMerchantListingService>;
