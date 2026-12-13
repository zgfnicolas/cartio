import {
  NEARBY_DEFAULT_RADIUS_METERS,
  roundLocationTo100m,
  toScoreSummary,
  type MerchantLocation,
} from '@cartio/shared';
import type {
  MenuAssistantCandidate,
  MenuAssistantRepository,
} from './menu-assistant.repository.ts';

const MENU_ITEMS_LIMIT = 50;

export type MenuAssistantSearchInput = {
  query: string;
  maxPriceCents?: number;
  near: boolean;
  limit: number;
};

type Dependencies = {
  repository: Pick<MenuAssistantRepository, 'findAvailableCandidates' | 'findAvailableByMerchant'>;
  embedQuery: (text: string) => Promise<number[]>;
};

function compareCandidates(first: MenuAssistantCandidate, second: MenuAssistantCandidate) {
  return (
    second.adjustedScore - first.adjustedScore ||
    first.cosineDistance - second.cosineDistance ||
    first.menuItemId.localeCompare(second.menuItemId)
  );
}

export function createMenuAssistantService({ repository, embedQuery }: Dependencies) {
  return {
    async searchItems(input: MenuAssistantSearchInput, location?: MerchantLocation) {
      const embedding = await embedQuery(input.query);
      const roundedLocation = input.near && location ? roundLocationTo100m(location) : undefined;
      const candidates = await repository.findAvailableCandidates({
        embedding,
        ...(input.maxPriceCents !== undefined && { maxPriceCents: input.maxPriceCents }),
        ...(roundedLocation && { location: roundedLocation }),
        radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
        candidateLimit: Math.min(Math.max(input.limit * 4, 20), 40),
      });

      return {
        results: candidates
          .sort(compareCandidates)
          .slice(0, input.limit)
          .map((candidate) => ({
            menuItemId: candidate.menuItemId,
            merchantId: candidate.merchantId,
            merchantSlug: candidate.merchantSlug,
            merchantName: candidate.merchantName,
            name: candidate.name,
            description: candidate.description,
            priceCents: candidate.priceCents,
            ...toScoreSummary(candidate.scoreSum, candidate.reviewCount),
            adjustedScore: candidate.adjustedScore,
            similarity: 1 - candidate.cosineDistance,
            ...(candidate.distanceMeters !== undefined && {
              distanceMeters: candidate.distanceMeters,
            }),
          })),
      };
    },

    async getAvailableByMerchant(merchantId: string) {
      const rows = await repository.findAvailableByMerchant(merchantId, MENU_ITEMS_LIMIT + 1);
      const menuTruncated = rows.length > MENU_ITEMS_LIMIT;
      return {
        menuItems: rows.slice(0, MENU_ITEMS_LIMIT).map((item) => ({
          menuItemId: item.menuItemId,
          categoryName: item.categoryName,
          name: item.name,
          description: item.description,
          priceCents: item.priceCents,
          ...toScoreSummary(item.scoreSum, item.reviewCount),
          adjustedScore: item.adjustedScore,
        })),
        menuTruncated,
      };
    },
  };
}

export type MenuAssistantService = ReturnType<typeof createMenuAssistantService>;
