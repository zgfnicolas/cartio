import {
  NEARBY_DEFAULT_RADIUS_METERS,
  roundLocationTo100m,
  toScoreSummary,
  type MerchantLocation,
} from '@cartio/shared';
import { normalizeSearchText } from '../../lib/search-text.ts';
import { rankCandidates, sortMenuItems, type MenuSort } from './menu-assistant.rules.ts';
import type { MenuAssistantRepository } from './menu-assistant.repository.ts';

const MENU_ITEMS_LIMIT = 50;

export type MenuAssistantSearchInput = {
  query: string;
  maxPriceCents?: number;
  minPriceCents?: number;
  category?: string;
  /** Comercios que cumplen los filtros del comercio; `undefined` = no se restringe. */
  merchantIds?: readonly string[];
  sort?: MenuSort;
  near: boolean;
  limit: number;
};

type Dependencies = {
  repository: Pick<
    MenuAssistantRepository,
    'findAvailableCandidates' | 'findAvailableByMerchant' | 'findAvailableByIds'
  >;
  embedQuery: (text: string) => Promise<number[]>;
};

export function createMenuAssistantService({ repository, embedQuery }: Dependencies) {
  return {
    async searchItems(input: MenuAssistantSearchInput, location?: MerchantLocation) {
      const embedding = await embedQuery(input.query);
      // RNF-09: redondeamos a 100 m antes de consultar PostGIS.
      const roundedLocation = location ? roundLocationTo100m(location) : undefined;
      const rankings = await repository.findAvailableCandidates({
        embedding,
        text: normalizeSearchText(input.query),
        ...(input.maxPriceCents !== undefined && { maxPriceCents: input.maxPriceCents }),
        ...(input.minPriceCents !== undefined && { minPriceCents: input.minPriceCents }),
        ...(input.merchantIds && { merchantIds: input.merchantIds }),
        ...(input.category && { category: normalizeSearchText(input.category) }),
        ...(roundedLocation && { location: roundedLocation, near: input.near }),
        radiusMeters: NEARBY_DEFAULT_RADIUS_METERS,
        candidateLimit: Math.min(Math.max(input.limit * 4, 20), 40),
      });

      // La relevancia manda; el puntaje ajustado (RN-15) desempata entre los relevantes. Un orden
      // pedido ("el más barato") reordena TODOS los relevantes antes de cortar.
      return {
        results: sortMenuItems(rankCandidates(rankings), input.sort ?? 'relevance')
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
            // Sin embedding (plato recién creado) no hay similitud por significado.
            similarity: candidate.cosineDistance === null ? 0 : 1 - candidate.cosineDistance,
            ...(candidate.distanceMeters !== undefined && {
              distanceMeters: candidate.distanceMeters,
            }),
          })),
      };
    },

    async getAvailableByIds(menuItemIds: readonly string[]) {
      return repository.findAvailableByIds(menuItemIds);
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
