import {
  NEARBY_DEFAULT_RADIUS_METERS,
  merchantTypeSchema,
  roundLocationTo100m,
  toScoreSummary,
  type MerchantLocation,
} from '@cartio/shared';
import type { z } from 'zod';
import { normalizeSearchText } from '../../lib/search-text.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
import { rankMerchantsByText } from './merchants-assistant.rules.ts';
import type { MerchantAssistantRepository } from './merchants-assistant.repository.ts';

export type MerchantAssistantSearchInput = {
  query?: string;
  type?: z.infer<typeof merchantTypeSchema>;
  openNow: boolean;
  near: boolean;
  limit: number;
};

type Dependencies = {
  repository: Pick<MerchantAssistantRepository, 'searchActive' | 'findPublicSummaryById'>;
  now?: () => Date;
  timeZone?: string;
};

export function createMerchantAssistantService({
  repository,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: Dependencies) {
  return {
    async search(input: MerchantAssistantSearchInput, location?: MerchantLocation) {
      const clock = wallClockAt(now(), timeZone);
      const roundedLocation = input.near && location ? roundLocationTo100m(location) : undefined;
      const text = input.query === undefined ? '' : normalizeSearchText(input.query);
      const { primary, fuzzy } = await repository.searchActive({
        ...(text !== '' && { text }),
        ...(input.type !== undefined && { type: input.type }),
        ...(input.openNow && {
          openAtWeekMinute: clock.dayOfWeek * 24 * 60 + clock.minutes,
        }),
        ...(roundedLocation && { location: roundedLocation }),
        radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
        limit: input.limit,
        candidateLimit:
          input.near || text !== '' ? Math.min(Math.max(input.limit * 4, 20), 40) : input.limit,
      });
      // Con texto manda la relevancia (RN-15 desempata); sin texto, el puntaje ajustado.
      const rankedRows =
        text !== ''
          ? rankMerchantsByText({ primary, fuzzy })
          : input.near
            ? primary.toSorted(
                (first, second) =>
                  second.adjustedScore - first.adjustedScore ||
                  (first.distanceMeters ?? Number.POSITIVE_INFINITY) -
                    (second.distanceMeters ?? Number.POSITIVE_INFINITY) ||
                  first.merchantId.localeCompare(second.merchantId),
              )
            : primary;

      return {
        results: rankedRows.slice(0, input.limit).map((row) => ({
          merchantId: row.merchantId,
          slug: row.slug,
          name: row.name,
          typeSlug: merchantTypeSchema.parse(row.typeSlug),
          ...toScoreSummary(row.scoreSum, row.reviewCount),
          adjustedScore: row.adjustedScore,
          openNow: isOpenNow(row.openingHours, clock),
          ...(row.distanceMeters !== undefined && {
            distanceMeters: row.distanceMeters,
          }),
        })),
      };
    },

    async getPublicSummary(merchantId: string) {
      const row = await repository.findPublicSummaryById(merchantId);
      if (!row) return null;

      const clock = wallClockAt(now(), timeZone);
      const { scoreSum, openingHours, typeSlug, ...profile } = row;
      return {
        ...profile,
        typeSlug: merchantTypeSchema.parse(typeSlug),
        ...toScoreSummary(scoreSum, row.reviewCount),
        openNow: isOpenNow(openingHours, clock),
        openingHours: openingHours.map(({ dayOfWeek, opensAt, closesAt }) => ({
          dayOfWeek,
          opensAt: opensAt.slice(0, 5),
          closesAt: closesAt.slice(0, 5),
        })),
      };
    },
  };
}

export type MerchantAssistantService = ReturnType<typeof createMerchantAssistantService>;
