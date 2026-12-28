import {
  merchantTypeSchema,
  type MerchantCard,
  type MerchantCategoryLeader,
  type MerchantCategoryLeadersResponse,
  type MerchantCategorySummary,
} from '@cartio/shared';
import type { ImageStorage } from '../../lib/storage/storage.ts';
import type { MerchantCategoryLeadersRepository } from './merchants-category-leaders.repository.ts';
import { pickCategoryLeader, pickStampsPodium } from './merchants-category-leaders.rules.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
import { toScoreSummary } from './merchants-score.rules.ts';
import { toMerchantImages } from './merchants.service.ts';

export type MerchantCategoryLeadersServiceDeps = {
  repository: Pick<MerchantCategoryLeadersRepository, 'listCategoriesAndOpenCandidates'>;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMerchantCategoryLeadersService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantCategoryLeadersServiceDeps) {
  return {
    async list(): Promise<MerchantCategoryLeadersResponse> {
      const currentInstant = now();
      const clock = wallClockAt(currentInstant, timeZone);
      const weekMinute = clock.dayOfWeek * 24 * 60 + clock.minutes;

      const { categories, openCandidates, stampsPodiumCandidates } =
        await repository.listCategoriesAndOpenCandidates(weekMinute, currentInstant);

      // Agrupa únicamente candidatos efectivamente abiertos en el mismo instante (RN-40, RN-41).
      const openByType = new Map<string, typeof openCandidates>();
      for (const candidate of openCandidates) {
        if (!isOpenNow(candidate.openingHours, clock)) continue;
        const list = openByType.get(candidate.typeSlug);
        if (list) list.push(candidate);
        else openByType.set(candidate.typeSlug, [candidate]);
      }

      const categorySummaries: MerchantCategorySummary[] = [];
      const leaders: MerchantCategoryLeader[] = [];

      for (const category of categories) {
        const parsedSlug = merchantTypeSchema.safeParse(category.slug);
        if (!parsedSlug.success) continue;
        const slug = parsedSlug.data;
        const openInCategory = openByType.get(slug) ?? [];

        categorySummaries.push({
          slug,
          name: category.name,
          activeCount: category.activeCount,
          openCount: openInCategory.length,
        });

        const winner = pickCategoryLeader(openInCategory);
        if (!winner) continue;

        // Nunca se exponen conteos internos de desempate (empleados, sellos, canjes).
        leaders.push({
          category: { slug, name: category.name },
          merchant: {
            id: winner.id,
            slug: winner.slug,
            name: winner.name,
            typeSlug: slug,
            address: winner.address,
            priceRange: winner.priceRange,
            ...toMerchantImages(
              { logoPath: winner.logoPath, coverPath: winner.coverPath },
              storage,
            ),
            ...toScoreSummary(winner.scoreSum, winner.reviewCount),
            openNow: true,
            featuredReward: winner.featuredReward,
          },
        });
      }

      const stampsPodium: MerchantCard[] = [];
      for (const candidate of pickStampsPodium(stampsPodiumCandidates, 3)) {
        const parsedSlug = merchantTypeSchema.safeParse(candidate.typeSlug);
        if (!parsedSlug.success) continue;
        stampsPodium.push({
          id: candidate.id,
          slug: candidate.slug,
          name: candidate.name,
          typeSlug: parsedSlug.data,
          address: candidate.address,
          priceRange: candidate.priceRange,
          ...toMerchantImages(
            { logoPath: candidate.logoPath, coverPath: candidate.coverPath },
            storage,
          ),
          ...toScoreSummary(candidate.scoreSum, candidate.reviewCount),
          openNow: isOpenNow(candidate.openingHours, clock),
          featuredReward: candidate.featuredReward,
        });
      }

      return { categories: categorySummaries, leaders, stampsPodium };
    },
  };
}

export type MerchantCategoryLeadersService = ReturnType<
  typeof createMerchantCategoryLeadersService
>;
