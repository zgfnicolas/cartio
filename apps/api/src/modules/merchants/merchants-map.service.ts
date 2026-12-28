import type { MerchantMapQuery } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
import type { MerchantMapRepository } from './merchants-map.repository.ts';
import { toScoreSummary } from './merchants-score.rules.ts';
import { toMerchantImages } from './merchants.service.ts';

export type MerchantMapServiceDeps = {
  repository: Pick<MerchantMapRepository, 'findInViewport'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMerchantMapService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantMapServiceDeps) {
  return {
    async findInViewport(query: MerchantMapQuery) {
      const clock = wallClockAt(now(), timeZone);
      const rows = await repository.findInViewport({
        bounds: {
          west: query.west,
          south: query.south,
          east: query.east,
          north: query.north,
        },
        q: query.q,
        type: query.type,
        // RN-41: filtra por "abierto ahora" con el minuto de la semana en hora de Argentina.
        openAtWeekMinute: query.openNow ? clock.dayOfWeek * 24 * 60 + clock.minutes : undefined,
        minScore: query.minScore,
        priceRanges: query.priceRange,
        tags: query.tags,
        limit: query.limit,
      });

      const truncated = rows.length > query.limit;
      const page = truncated ? rows.slice(0, query.limit) : rows;

      return {
        items: page.map(
          ({
            id,
            slug,
            name,
            typeSlug,
            address,
            priceRange,
            logoPath,
            coverPath,
            openingHours,
            scoreSum,
            reviewCount,
            location,
          }) => ({
            id,
            slug,
            name,
            typeSlug,
            address,
            priceRange,
            ...toMerchantImages({ logoPath, coverPath }, storage),
            // RN-14 y RN-41: Puntuación desde 3 reseñas ("Nuevo" antes) y apertura en hora de Argentina.
            ...toScoreSummary(scoreSum, reviewCount),
            openNow: isOpenNow(openingHours, clock),
            location: { longitude: location.x, latitude: location.y },
          }),
        ),
        truncated,
      };
    },
  };
}

export type MerchantMapService = ReturnType<typeof createMerchantMapService>;
