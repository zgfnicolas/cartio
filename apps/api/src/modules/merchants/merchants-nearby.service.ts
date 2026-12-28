import { roundLocationTo100m, type NearbyMerchantsRequest } from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
import type { MerchantNearbyRepository } from './merchants-nearby.repository.ts';
import {
  decodeMerchantNearbyCursor,
  encodeMerchantNearbyCursor,
} from './merchants-nearby.rules.ts';
import { toScoreSummary } from './merchants-score.rules.ts';
import { toMerchantImages } from './merchants.service.ts';

export type MerchantNearbyServiceDeps = {
  repository: Pick<MerchantNearbyRepository, 'findNearby'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMerchantNearbyService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantNearbyServiceDeps) {
  return {
    async search(input: NearbyMerchantsRequest) {
      const cursor = input.cursor ? decodeMerchantNearbyCursor(input.cursor) : undefined;
      // Defensa en profundidad: aunque la web ya redondee a ~100 m, la API vuelve a redondear y nunca guarda ni loguea coordenadas.
      const location = roundLocationTo100m(input.location);
      const clock = wallClockAt(now(), timeZone);
      const rows = await repository.findNearby({
        location,
        radiusMeters: input.radiusMeters,
        q: input.q,
        type: input.type,
        // RN-41: filtra por "abierto ahora" con el minuto de la semana en hora de Argentina.
        openAtWeekMinute: input.openNow ? clock.dayOfWeek * 24 * 60 + clock.minutes : undefined,
        minScore: input.minScore,
        priceRanges: input.priceRange,
        tags: input.tags,
        cursor,
        limit: input.limit,
      });

      const hasMore = rows.length > input.limit;
      const page = hasMore ? rows.slice(0, input.limit) : rows;
      const last = page.at(-1);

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
            distanceMeters,
            featuredReward,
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
            distanceMeters,
            featuredReward,
          }),
        ),
        nextCursor:
          hasMore && last
            ? encodeMerchantNearbyCursor({
                distanceMetersExact: last.distanceMetersExact,
                id: last.id,
              })
            : null,
      };
    },
  };
}

export type MerchantNearbyService = ReturnType<typeof createMerchantNearbyService>;
