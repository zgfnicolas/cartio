import {
  NEARBY_DEFAULT_RADIUS_METERS,
  menuItemTagSchema,
  roundLocationTo100m,
  toScoreSummary,
  type MerchantLocation,
} from '@cartio/shared';
import type { z } from 'zod';
import { normalizeSearchText } from '../../lib/search-text.ts';
import {
  rankCandidatesWithRelevance,
  sortMenuItems,
  type MenuSort,
} from './menu-assistant.rules.ts';
import type { MenuAssistantRepository } from './menu-assistant.repository.ts';

type MenuItemTag = z.infer<typeof menuItemTagSchema>;

const MENU_ITEMS_LIMIT = 50;

export type MenuAssistantSearchInput = {
  query?: string | undefined;
  lexicalQuery?: string | undefined;
  maxPriceCents?: number | undefined;
  minPriceCents?: number | undefined;
  category?: string | undefined;
  categories?: readonly string[] | undefined;
  dietaryTags?: readonly MenuItemTag[] | undefined;
  excludeDietaryTags?: readonly MenuItemTag[] | undefined;
  excludeCategories?: readonly string[] | undefined;
  excludeTerms?: readonly string[] | undefined;
  /** Comercios que cumplen los filtros del comercio; `undefined` = no se restringe. */
  merchantIds?: readonly string[] | undefined;
  sort?: MenuSort | undefined;
  near: boolean;
  maxDistanceMeters?: number | undefined;
  limit: number;
};

type Dependencies = {
  repository: Pick<
    MenuAssistantRepository,
    'findAvailableCandidates' | 'findAvailableByMerchant' | 'findAvailableByIds'
  >;
  embedQuery: (text: string) => Promise<number[]>;
};

function parseItemTags(rawTags: readonly string[] | undefined): MenuItemTag[] | undefined {
  if (!rawTags) return undefined;
  return rawTags.flatMap((tag) => {
    const parsed = menuItemTagSchema.safeParse(tag);
    return parsed.success ? [parsed.data] : [];
  });
}

export function createMenuAssistantService({ repository, embedQuery }: Dependencies) {
  return {
    async searchItems(input: MenuAssistantSearchInput, location?: MerchantLocation) {
      const normalizedQuery = input.query ? normalizeSearchText(input.query) : '';
      const normalizedLexical = input.lexicalQuery
        ? normalizeSearchText(input.lexicalQuery)
        : undefined;
      const embedding =
        input.query !== undefined && input.query.trim().length > 0
          ? await embedQuery(input.query)
          : undefined;
      // RNF-09: redondeamos a 100 m antes de consultar PostGIS.
      const roundedLocation = location ? roundLocationTo100m(location) : undefined;
      const rankings = await repository.findAvailableCandidates({
        ...(embedding !== undefined && { embedding }),
        text: normalizedQuery,
        ...(normalizedLexical !== undefined && { lexicalText: normalizedLexical }),
        ...(input.maxPriceCents !== undefined && { maxPriceCents: input.maxPriceCents }),
        ...(input.minPriceCents !== undefined && { minPriceCents: input.minPriceCents }),
        ...(input.merchantIds && { merchantIds: input.merchantIds }),
        ...(input.category && { category: normalizeSearchText(input.category) }),
        ...(input.categories?.length && { categories: input.categories }),
        ...(input.dietaryTags?.length && { dietaryTags: input.dietaryTags }),
        ...(input.excludeDietaryTags?.length && { excludeDietaryTags: input.excludeDietaryTags }),
        ...(input.excludeCategories?.length && { excludeCategories: input.excludeCategories }),
        ...(input.excludeTerms?.length && { excludeTerms: input.excludeTerms }),
        ...(roundedLocation && { location: roundedLocation, near: input.near }),
        radiusMeters: input.maxDistanceMeters ?? NEARBY_DEFAULT_RADIUS_METERS,
        candidateLimit: Math.min(Math.max(input.limit * 4, 20), 40),
      });

      // La relevancia manda; el puntaje ajustado (RN-15) desempata entre los relevantes. Un orden
      // pedido ("el más barato") reordena TODOS los relevantes antes de cortar.
      const rankedWithScore = rankCandidatesWithRelevance(rankings);
      const relevanceById = new Map(
        rankedWithScore.map(({ item, relevanceScore }) => [item.menuItemId, relevanceScore]),
      );
      return {
        results: sortMenuItems(
          rankedWithScore.map(({ item }) => item),
          input.sort ?? 'relevance',
        )
          .slice(0, input.limit)
          .map((candidate) => {
            const tags = parseItemTags(candidate.tags);
            const relevanceScore = relevanceById.get(candidate.menuItemId) ?? 0;
            return {
              menuItemId: candidate.menuItemId,
              merchantId: candidate.merchantId,
              merchantSlug: candidate.merchantSlug,
              merchantName: candidate.merchantName,
              ...(candidate.categoryName !== undefined && { categoryName: candidate.categoryName }),
              name: candidate.name,
              description: candidate.description,
              priceCents: candidate.priceCents,
              ...(tags !== undefined && { tags }),
              ...toScoreSummary(candidate.scoreSum, candidate.reviewCount),
              adjustedScore: candidate.adjustedScore,
              // Sin embedding (plato recién creado) no hay similitud por significado.
              similarity: candidate.cosineDistance === null ? 0 : 1 - candidate.cosineDistance,
              relevanceScore,
              ...(candidate.distanceMeters !== undefined && {
                distanceMeters: candidate.distanceMeters,
              }),
            };
          }),
      };
    },

    async getAvailableByIds(menuItemIds: readonly string[]) {
      return repository.findAvailableByIds(menuItemIds);
    },

    async getAvailableByMerchant(
      merchantId: string,
      category?: string,
      dietaryTags?: readonly MenuItemTag[],
    ) {
      const rows = await repository.findAvailableByMerchant(
        merchantId,
        MENU_ITEMS_LIMIT + 1,
        ...(category !== undefined ? [category] : dietaryTags?.length ? [undefined] : []),
        ...(dietaryTags?.length ? [dietaryTags] : []),
      );
      const menuTruncated = rows.length > MENU_ITEMS_LIMIT;
      return {
        menuItems: rows.slice(0, MENU_ITEMS_LIMIT).map((item) => ({
          menuItemId: item.menuItemId,
          categoryName: item.categoryName,
          name: item.name,
          description: item.description,
          priceCents: item.priceCents,
          tags: parseItemTags(item.tags) ?? [],
          ...toScoreSummary(item.scoreSum, item.reviewCount),
          adjustedScore: item.adjustedScore,
        })),
        menuTruncated,
      };
    },
  };
}

export type MenuAssistantService = ReturnType<typeof createMenuAssistantService>;
