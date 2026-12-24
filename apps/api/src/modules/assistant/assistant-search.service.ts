import {
  AGENT_INSIGHT_TRAIT_MIN_RATIO,
  AGENT_INSIGHT_TRAIT_MIN_REVIEWS,
  fitItemsWithinByteBudget,
  utf8ByteLength,
  type menuItemTagSchema,
  type AssistantRecommendationSignals,
  type MenuItemInsight,
  type MerchantInsight,
  type MerchantLocation,
  type Place,
} from '@cartio/shared';
import type { z } from 'zod';
import type { MenuAssistantService } from '../menu/menu-assistant.service.ts';
import type { MerchantAssistantService } from '../merchants/merchants-assistant.service.ts';
import type { MerchantFavoritesService } from '../merchants/merchants-favorites.service.ts';
import type { RedemptionsAssistantService } from '../redemptions/redemptions-assistant.service.ts';
import type { ReviewsAssistantService } from '../reviews/reviews-assistant.service.ts';
import type { AssistantCatalogService } from './assistant-catalog.service.ts';
import { MAX_TOOL_RESULT_BYTES } from './assistant-loop.rules.ts';
import { normalizeUnderstandingTerm } from './assistant-query-understanding.rules.ts';
import { rankAssistantCandidates, WAIT_TIME_ORDER } from './assistant-ranking.rules.ts';
import { DEFAULT_SEARCH_SYNONYMS } from './assistant-search-synonyms.catalog.ts';
import type {
  AssistantComparedMerchant,
  AssistantMenuItemResult,
  AssistantMerchantDetails,
  AssistantMerchantResult,
  AssistantToolServices,
  SearchMerchantsToolInput,
} from './assistant-tools.ts';

type MenuItemTag = z.infer<typeof menuItemTagSchema>;

const TOOL_OUTPUT_BYTE_BUDGET = MAX_TOOL_RESULT_BYTES - 512;

type Dependencies = {
  menu: Pick<MenuAssistantService, 'searchItems' | 'getAvailableByMerchant'>;
  merchants: Pick<
    MerchantAssistantService,
    | 'search'
    | 'findEligibleMerchantIds'
    | 'getSummaries'
    | 'getPublicSummary'
    | 'getPublicSummariesByIds'
  >;
  reviews: Pick<ReviewsAssistantService, 'search'>;
  redemptions: Pick<
    RedemptionsAssistantService,
    'findActiveRewards' | 'listCustomerStampCards' | 'listStampMerchantIds'
  >;
  // Favoritos del propio cliente (#334): el id lo pone el servidor, nunca el modelo.
  favorites: Pick<MerchantFavoritesService, 'listActiveMerchantIds'>;
  catalog: Pick<
    AssistantCatalogService,
    'getMerchantInsights' | 'getMenuItemInsights' | 'listPlaces' | 'getVocabulary'
  >;
};

const SYNONYM_CANONICAL_MAP = (() => {
  const map = new Map<string, string>();
  for (const entry of DEFAULT_SEARCH_SYNONYMS) {
    if (entry.targetKind === 'canonical_term') {
      map.set(normalizeUnderstandingTerm(entry.term), entry.targetValue);
    }
  }
  return map;
})();

function expandLexicalQuery(query: string | undefined): string | undefined {
  if (!query) return undefined;
  const normalized = normalizeUnderstandingTerm(query);
  if (!normalized) return undefined;
  const extra = new Set<string>();
  for (const [term, canonical] of SYNONYM_CANONICAL_MAP) {
    const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const matchesTerm = new RegExp(`(?<!\\p{L})${escapedTerm}(?!\\p{L})`, 'u').test(normalized);
    if (matchesTerm && !normalized.includes(normalizeUnderstandingTerm(canonical))) {
      extra.add(canonical);
    }
  }
  return extra.size > 0 ? `${query} ${[...extra].join(' ')}`.trim() : query;
}

function buildSignals(
  insight: MerchantInsight | undefined,
  dishTags?: readonly MenuItemTag[],
  opensAt?: AssistantRecommendationSignals['opensAt'],
): AssistantRecommendationSignals | undefined {
  const signals: AssistantRecommendationSignals = {};
  // Próxima apertura de un comercio cerrado: la calcula el servidor desde los horarios (#333).
  if (opensAt) signals.opensAt = opensAt;

  if (dishTags && dishTags.length > 0) {
    signals.dietaryTags = [...dishTags];
  } else if (dishTags === undefined && insight) {
    const presentTags = (Object.entries(insight.dietaryTagCounts) as Array<[MenuItemTag, number]>)
      .filter(([, count]) => count > 0)
      .map(([tag]) => tag);
    if (presentTags.length > 0) signals.dietaryTags = presentTags;
  }

  if (insight) {
    const hasEnoughReviews = insight.publishedReviewCount >= AGENT_INSIGHT_TRAIT_MIN_REVIEWS;
    if (hasEnoughReviews) {
      if (insight.aspectAverages.ambience !== null) {
        signals.ambienceScore = insight.aspectAverages.ambience;
      }
      if (insight.aspectAverages.service !== null) {
        signals.serviceScore = insight.aspectAverages.service;
      }
      if (insight.aspectAverages.valueForMoney !== null) {
        signals.valueScore = insight.aspectAverages.valueForMoney;
      }
      if (insight.typicalWaitTime !== null) {
        signals.typicalWaitTime = insight.typicalWaitTime;
      }
    }
    if (insight.rewards.cheapest) {
      signals.featuredReward = {
        name: insight.rewards.cheapest.name,
        stampCost: insight.rewards.cheapest.stampCost,
      };
    }
    signals.recentReviews90d = insight.recentReviews90d;
    if (insight.featuredTraits.length > 0) {
      signals.verifiedTags = [...insight.featuredTraits];
    }
  }

  return Object.keys(signals).length > 0 ? signals : undefined;
}

function insightMatchesCriteria(
  insight: MerchantInsight | undefined,
  input: SearchMerchantsToolInput,
): boolean {
  const needsInsight =
    input.minAspectScore !== undefined ||
    input.occasion !== undefined ||
    input.mealTime !== undefined ||
    input.serviceMode !== undefined ||
    input.maxWaitTime !== undefined ||
    input.maxSpendPerPersonCents !== undefined ||
    input.hasReward !== undefined ||
    (input.dietaryTags?.length ?? 0) > 0;
  if (!needsInsight) return true;
  if (!insight) return false;

  if (input.minAspectScore !== undefined) {
    if (insight.publishedReviewCount < AGENT_INSIGHT_TRAIT_MIN_REVIEWS) return false;
    const avg = insight.aspectAverages[input.minAspectScore.aspect];
    if (avg === null || avg < input.minAspectScore.min) return false;
  }
  if (input.occasion !== undefined) {
    if (insight.publishedReviewCount < AGENT_INSIGHT_TRAIT_MIN_REVIEWS) return false;
    const entry = insight.occasions.find((item) => item.value === input.occasion);
    if (!entry || entry.ratio < AGENT_INSIGHT_TRAIT_MIN_RATIO) return false;
  }
  if (input.mealTime !== undefined) {
    if (insight.publishedReviewCount < AGENT_INSIGHT_TRAIT_MIN_REVIEWS) return false;
    const entry = insight.mealTimes.find((item) => item.value === input.mealTime);
    if (!entry || entry.ratio < AGENT_INSIGHT_TRAIT_MIN_RATIO) return false;
  }
  if (input.serviceMode !== undefined) {
    if (insight.publishedReviewCount < AGENT_INSIGHT_TRAIT_MIN_REVIEWS) return false;
    const entry = insight.serviceModes.find((item) => item.value === input.serviceMode);
    if (!entry || entry.ratio < AGENT_INSIGHT_TRAIT_MIN_RATIO) return false;
  }
  if (input.maxWaitTime !== undefined) {
    if (
      insight.publishedReviewCount < AGENT_INSIGHT_TRAIT_MIN_REVIEWS ||
      !insight.typicalWaitTime
    ) {
      return false;
    }
    const maxOrder = WAIT_TIME_ORDER[input.maxWaitTime];
    const actualOrder = WAIT_TIME_ORDER[insight.typicalWaitTime];
    if (actualOrder > maxOrder) return false;
  }
  if (input.maxSpendPerPersonCents !== undefined) {
    if (
      insight.medianSpendPerPersonCents === null ||
      insight.medianSpendPerPersonCents > input.maxSpendPerPersonCents
    ) {
      return false;
    }
  }
  if (input.hasReward !== undefined) {
    const hasActiveReward = insight.rewards.activeCount > 0;
    if (hasActiveReward !== input.hasReward) return false;
  }
  if (input.dietaryTags?.length) {
    for (const tag of input.dietaryTags) {
      if ((insight.dietaryTagCounts[tag] ?? 0) <= 0) return false;
    }
  }
  return true;
}

function menuSortFallback(
  sort: SearchMerchantsToolInput['sort'],
): 'relevance' | 'price_asc' | 'price_desc' | 'score' | 'distance' {
  const first = sort?.[0];
  if (!first) return 'relevance';
  if (first.by === 'price') return first.direction === 'asc' ? 'price_asc' : 'price_desc';
  if (first.by === 'score') return 'score';
  if (first.by === 'distance') return 'distance';
  return 'relevance';
}

type ResolvedOrigin =
  | {
      ok: true;
      location: MerchantLocation | undefined;
      near: boolean;
      maxDistanceMeters?: number | undefined;
    }
  | { ok: false };

/**
 * Orquestador de las 9 herramientas del agente (#332): consulta únicamente servicios de
 * `menu`, `merchants`, `reviews`, `redemptions` y `assistant-catalog`, y aplica ranking
 * multicriterio determinista en el servidor (ADR 0008, D8).
 */
export function createAssistantSearchService({
  menu,
  merchants,
  reviews,
  redemptions,
  favorites,
  catalog,
}: Dependencies): AssistantToolServices {
  async function resolveOrigin(
    placeSlug: string | undefined,
    clientLocation: MerchantLocation | undefined,
    near: boolean,
    maxDistanceMeters?: number,
  ): Promise<ResolvedOrigin> {
    if (placeSlug) {
      const { items } = await catalog.listPlaces({ maxBytes: Number.MAX_SAFE_INTEGER });
      const matched = items.find((place) => place.slug === placeSlug);
      if (!matched) {
        // RN-30 y RNF-09: si la zona pedida no existe, falla cerrado sin caer a la ubicación del cliente.
        return { ok: false };
      }
      return {
        ok: true,
        location: matched.center,
        near: true,
        maxDistanceMeters: maxDistanceMeters ?? matched.radiusMeters,
      };
    }
    return {
      ok: true,
      location: clientLocation,
      near,
      ...(maxDistanceMeters !== undefined && { maxDistanceMeters }),
    };
  }

  const service: AssistantToolServices = {
    async searchDishes(input, clientLocation, restrictToMerchantIds) {
      const origin = await resolveOrigin(
        input.placeSlug,
        clientLocation,
        input.near,
        input.maxDistanceMeters,
      );
      if (!origin.ok) return { results: [] };

      const merchantIds = await merchants.findEligibleMerchantIds(
        {
          openNow: input.openNow,
          near: origin.near,
          ...(input.types?.length && { types: input.types }),
          ...(input.excludeTypes?.length && { excludeTypes: input.excludeTypes }),
          ...(input.excludeMerchantIds?.length && {
            excludeMerchantIds: input.excludeMerchantIds,
          }),
          // `scope: 'mine'` (#334): solo los comercios del cliente; `[]` fuerza resultado vacío.
          ...(restrictToMerchantIds !== undefined && {
            eligibleMerchantIds: restrictToMerchantIds,
          }),
          ...(input.at !== undefined && { at: input.at }),
          ...(input.minScore !== undefined && { minScore: input.minScore }),
          ...(input.priceRanges !== undefined && { priceRanges: input.priceRanges }),
          ...(input.services !== undefined && { services: input.services }),
          ...(input.paymentMethods !== undefined && { paymentMethods: input.paymentMethods }),
          ...(origin.maxDistanceMeters !== undefined && {
            maxDistanceMeters: origin.maxDistanceMeters,
          }),
        },
        origin.location,
      );

      const candidateFetchLimit = Math.min(Math.max(input.limit * 3, 12), 25);
      const lexicalQuery = expandLexicalQuery(input.query);
      const { results } = await menu.searchItems(
        {
          ...(input.query !== undefined && { query: input.query }),
          ...(lexicalQuery !== undefined && lexicalQuery !== input.query && { lexicalQuery }),
          near: origin.near,
          limit: candidateFetchLimit,
          sort: menuSortFallback(input.sort),
          ...(input.maxPriceCents !== undefined && { maxPriceCents: input.maxPriceCents }),
          ...(input.minPriceCents !== undefined && { minPriceCents: input.minPriceCents }),
          ...(input.categories?.length && { categories: input.categories }),
          ...(input.dietaryTags?.length && { dietaryTags: input.dietaryTags }),
          ...(input.excludeDietaryTags?.length && {
            excludeDietaryTags: input.excludeDietaryTags,
          }),
          ...(input.excludeCategories?.length && { excludeCategories: input.excludeCategories }),
          ...(input.excludeTerms?.length && { excludeTerms: input.excludeTerms }),
          ...(origin.maxDistanceMeters !== undefined && {
            maxDistanceMeters: origin.maxDistanceMeters,
          }),
          ...(merchantIds !== undefined && { merchantIds }),
        },
        origin.location,
      );

      const uniqueMerchantIds = [...new Set(results.map((result) => result.merchantId))];
      const [summaries, insightsPayload] = await Promise.all([
        merchants.getSummaries(uniqueMerchantIds),
        uniqueMerchantIds.length > 0
          ? catalog.getMerchantInsights({
              merchantIds: uniqueMerchantIds,
              maxBytes: Number.MAX_SAFE_INTEGER,
            })
          : Promise.resolve({ items: [] as MerchantInsight[], truncated: false, bytes: 2 }),
      ]);
      const insightsByMerchant = new Map(
        insightsPayload.items.map((item) => [item.merchantId, item]),
      );

      const enriched: AssistantMenuItemResult[] = results.map((result) => {
        const summary = summaries.get(result.merchantId);
        // `opensAt` viaja en las señales, no dentro del comercio.
        const { opensAt, ...merchant } = summary ?? { opensAt: undefined };
        const insight = insightsByMerchant.get(result.merchantId);
        const signals = buildSignals(insight, result.tags, opensAt);
        return {
          ...result,
          ...(summary && {
            merchant: merchant as NonNullable<AssistantMenuItemResult['merchant']>,
          }),
          ...(signals && { signals }),
        };
      });

      const ranked = rankAssistantCandidates(
        enriched.map((item) => {
          const insight = insightsByMerchant.get(item.merchantId);
          return {
            item,
            id: item.menuItemId,
            adjustedScore: item.adjustedScore,
            isNew: item.isNew,
            similarity: item.similarity,
            relevanceScore: item.relevanceScore,
            priceCents: item.priceCents,
            priceRange: item.merchant?.priceRange,
            distanceMeters: item.distanceMeters,
            aspectScores: insight?.aspectAverages,
            recentReviews90d: insight?.recentReviews90d,
            typicalWaitTime: insight?.typicalWaitTime,
            hasReward: (insight?.rewards.activeCount ?? 0) > 0,
            verifiedTags: insight?.featuredTraits,
          };
        }),
        {
          sort: input.sort,
          soft: input.soft,
          near: origin.near,
          maxPriceCents: input.maxPriceCents,
        },
      )
        .slice(0, input.limit)
        .map(({ item }) => item);

      return { results: ranked };
    },

    async searchMerchants(input, clientLocation, restrictToMerchantIds) {
      const origin = await resolveOrigin(
        input.placeSlug,
        clientLocation,
        input.near,
        input.maxDistanceMeters,
      );
      if (!origin.ok) return { results: [] };

      const usesInsights =
        input.minAspectScore !== undefined ||
        input.occasion !== undefined ||
        input.mealTime !== undefined ||
        input.serviceMode !== undefined ||
        input.maxWaitTime !== undefined ||
        input.maxSpendPerPersonCents !== undefined ||
        input.hasReward !== undefined ||
        (input.dietaryTags?.length ?? 0) > 0;

      const insightById = new Map<string, MerchantInsight>();
      let eligibleMerchantIds: string[] | undefined;
      if (usesInsights) {
        const allInsights = await catalog.getMerchantInsights({
          maxBytes: Number.MAX_SAFE_INTEGER,
        });
        for (const item of allInsights.items) insightById.set(item.merchantId, item);
        eligibleMerchantIds = allInsights.items
          .filter((item) => insightMatchesCriteria(item, input))
          .map((item) => item.merchantId);
      }
      // `scope: 'mine'` (#334): se cruza con lo que ya filtraron los insights, nunca los pisa.
      if (restrictToMerchantIds !== undefined) {
        const allowed = new Set(restrictToMerchantIds);
        eligibleMerchantIds =
          eligibleMerchantIds === undefined
            ? [...allowed]
            : eligibleMerchantIds.filter((id) => allowed.has(id));
      }

      const candidateFetchLimit = Math.min(Math.max(input.limit * 3, 12), 25);
      const lexicalQuery = expandLexicalQuery(input.query);
      const { results } = await merchants.search(
        {
          openNow: input.openNow,
          near: origin.near,
          limit: candidateFetchLimit,
          ...(input.query !== undefined && { query: input.query }),
          ...(lexicalQuery !== undefined && lexicalQuery !== input.query && { lexicalQuery }),
          ...(input.types?.length && { types: input.types }),
          ...(input.excludeTypes?.length && { excludeTypes: input.excludeTypes }),
          ...(input.excludeMerchantIds?.length && {
            excludeMerchantIds: input.excludeMerchantIds,
          }),
          ...(eligibleMerchantIds !== undefined && { eligibleMerchantIds }),
          ...(input.isNew !== undefined && { isNew: input.isNew }),
          ...(input.at !== undefined && { at: input.at }),
          ...(input.minScore !== undefined && { minScore: input.minScore }),
          ...(input.priceRanges !== undefined && { priceRanges: input.priceRanges }),
          ...(input.services !== undefined && { services: input.services }),
          ...(input.paymentMethods !== undefined && { paymentMethods: input.paymentMethods }),
          ...(origin.maxDistanceMeters !== undefined && {
            maxDistanceMeters: origin.maxDistanceMeters,
          }),
        },
        origin.location,
      );

      if (!usesInsights && results.length > 0) {
        const candidateInsights = await catalog.getMerchantInsights({
          merchantIds: results.map((row) => row.merchantId),
          maxBytes: Number.MAX_SAFE_INTEGER,
        });
        for (const item of candidateInsights.items) insightById.set(item.merchantId, item);
      }

      const enriched: AssistantMerchantResult[] = results.map(({ opensAt, ...row }) => {
        const insight = insightById.get(row.merchantId);
        const signals = buildSignals(insight, undefined, opensAt);
        return {
          ...row,
          ...(signals && { signals }),
        };
      });

      const ranked = rankAssistantCandidates(
        enriched.map((row) => {
          const insight = insightById.get(row.merchantId);
          return {
            row,
            id: row.merchantId,
            adjustedScore: row.adjustedScore,
            isNew: row.isNew,
            relevanceScore: row.relevanceScore,
            medianSpendPerPersonCents: insight?.medianSpendPerPersonCents ?? undefined,
            distanceMeters: row.distanceMeters,
            aspectScores: insight?.aspectAverages,
            recentReviews90d: insight?.recentReviews90d,
            typicalWaitTime: insight?.typicalWaitTime,
            hasReward: (insight?.rewards.activeCount ?? 0) > 0,
            verifiedTags: insight?.featuredTraits,
          };
        }),
        {
          sort: input.sort,
          soft: input.soft,
          near: origin.near,
          maxPriceCents: input.maxSpendPerPersonCents,
        },
      )
        .slice(0, input.limit)
        .map(({ row }) => row);

      return { results: ranked };
    },

    async searchReviewInsights(input) {
      const [{ results }, merchantInsightPayload, menuInsightPayload] = await Promise.all([
        reviews.search({
          ...(input.query !== undefined && { query: input.query }),
          ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
          ...(input.menuItemId !== undefined && { menuItemId: input.menuItemId }),
          limit: input.limit,
        }),
        input.merchantId !== undefined
          ? catalog.getMerchantInsights({
              merchantIds: [input.merchantId],
              maxBytes: TOOL_OUTPUT_BYTE_BUDGET,
            })
          : Promise.resolve(undefined),
        input.menuItemId !== undefined
          ? catalog.getMenuItemInsights({
              menuItemIds: [input.menuItemId],
              maxBytes: TOOL_OUTPUT_BYTE_BUDGET,
            })
          : Promise.resolve(undefined),
      ]);
      const merchantInsight: MerchantInsight | undefined = merchantInsightPayload?.items[0];
      const menuItemInsight: MenuItemInsight | undefined = menuInsightPayload?.items[0];
      const headerBytes = utf8ByteLength(
        JSON.stringify({
          results: [],
          ...(merchantInsight !== undefined && { merchantInsight }),
          ...(menuItemInsight !== undefined && { menuItemInsight }),
        }),
      );
      if (headerBytes >= TOOL_OUTPUT_BYTE_BUDGET) {
        const fitted = fitItemsWithinByteBudget(results, TOOL_OUTPUT_BYTE_BUDGET);
        return { results: fitted.items };
      }
      const fitted = fitItemsWithinByteBudget(
        results,
        Math.max(256, TOOL_OUTPUT_BYTE_BUDGET - headerBytes),
      );
      return {
        results: fitted.items,
        ...(merchantInsight !== undefined && { merchantInsight }),
        ...(menuItemInsight !== undefined && { menuItemInsight }),
      };
    },

    async getMerchantDetails(merchantId) {
      const profile = await merchants.getPublicSummary(merchantId);
      if (!profile) return null;
      const [menuResult, insightPayload] = await Promise.all([
        menu.getAvailableByMerchant(merchantId),
        catalog.getMerchantInsights({
          merchantIds: [merchantId],
          maxBytes: TOOL_OUTPUT_BYTE_BUDGET,
        }),
      ]);
      const insight = insightPayload.items[0];
      const signals = buildSignals(insight);
      let includedInsight = insight;
      if (includedInsight) {
        const withInsightBytes = utf8ByteLength(
          JSON.stringify({
            ...profile,
            menuItems: [],
            menuTruncated: true,
            insight: includedInsight,
            ...(signals !== undefined && { signals }),
          }),
        );
        if (withInsightBytes > TOOL_OUTPUT_BYTE_BUDGET - 256) {
          includedInsight = undefined;
        }
      }
      const headerBytes = utf8ByteLength(
        JSON.stringify({
          ...profile,
          menuItems: [],
          menuTruncated: true,
          ...(includedInsight !== undefined && { insight: includedInsight }),
          ...(signals !== undefined && { signals }),
        }),
      );
      const fittedMenu = fitItemsWithinByteBudget(
        menuResult.menuItems,
        Math.max(0, TOOL_OUTPUT_BYTE_BUDGET - headerBytes),
      );
      const details: AssistantMerchantDetails = {
        ...profile,
        menuItems: fittedMenu.items,
        menuTruncated: menuResult.menuTruncated || fittedMenu.truncated,
        ...(includedInsight !== undefined && { insight: includedInsight }),
        ...(signals !== undefined && { signals }),
      };
      return details;
    },

    async getMenu(input) {
      const profile = await merchants.getPublicSummary(input.merchantId);
      if (!profile) return null;
      const result = await menu.getAvailableByMerchant(
        input.merchantId,
        input.category,
        input.dietaryTags,
      );
      const filteredItems = input.dietaryTags?.length
        ? result.menuItems.filter((item) =>
            input.dietaryTags?.every((tag) => item.tags.includes(tag)),
          )
        : result.menuItems;
      const fitted = fitItemsWithinByteBudget(filteredItems, TOOL_OUTPUT_BYTE_BUDGET);
      return {
        merchantId: input.merchantId,
        menuItems: fitted.items,
        menuTruncated: result.menuTruncated || fitted.truncated,
      };
    },

    async compareMerchants(input) {
      const [profiles, insightPayload] = await Promise.all([
        merchants.getPublicSummariesByIds(input.merchantIds),
        catalog.getMerchantInsights({
          merchantIds: input.merchantIds,
          maxBytes: TOOL_OUTPUT_BYTE_BUDGET,
        }),
      ]);
      const insightsById = new Map(insightPayload.items.map((item) => [item.merchantId, item]));
      const entries: AssistantComparedMerchant[] = profiles.map((profile) => {
        const insight = insightsById.get(profile.merchantId);
        const signals = buildSignals(insight);
        return {
          profile,
          ...(insight !== undefined && { insight }),
          ...(signals !== undefined && { signals }),
        };
      });
      const fitted = fitItemsWithinByteBudget(entries, TOOL_OUTPUT_BYTE_BUDGET);
      return { merchants: fitted.items, truncated: fitted.truncated };
    },

    findRewards: (input) =>
      redemptions.findActiveRewards({
        ...(input.query !== undefined && { query: input.query }),
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
        ...(input.merchantTypes?.length && { merchantTypes: input.merchantTypes }),
        ...(input.maxStampCost !== undefined && { maxStampCost: input.maxStampCost }),
        limit: input.limit,
      }),

    async resolvePlace(name) {
      const normalized = normalizeUnderstandingTerm(name);
      if (!normalized) return { matches: [] };
      const { items } = await catalog.listPlaces({ maxBytes: Number.MAX_SAFE_INTEGER });
      const matches: Place[] = items.filter((place) => {
        const haystack = [place.slug, place.name, ...place.aliases].map(normalizeUnderstandingTerm);
        return haystack.some(
          (candidate) => candidate.includes(normalized) || normalized.includes(candidate),
        );
      });
      return { matches: matches.slice(0, 5) };
    },

    async listVocabulary() {
      const { vocabulary, truncated } = await catalog.getVocabulary({
        maxBytes: TOOL_OUTPUT_BYTE_BUDGET,
      });
      return { vocabulary, truncated };
    },

    // ── Datos del propio cliente (#334, RN-30): el id viene de la sesión del servidor ──────────────
    async listMyMerchantIds(customerId) {
      const [favoriteIds, stampIds] = await Promise.all([
        favorites.listActiveMerchantIds(customerId),
        redemptions.listStampMerchantIds(customerId),
      ]);
      return [...new Set([...favoriteIds, ...stampIds])];
    },

    async listMyFavorites(customerId, input, clientLocation) {
      const favoriteIds = await favorites.listActiveMerchantIds(customerId);
      if (favoriteIds.length === 0) return { results: [] };
      return service.searchMerchants(
        {
          openNow: input.openNow,
          near: false,
          limit: input.limit,
          ...(input.types?.length && { types: input.types }),
        },
        clientLocation,
        favoriteIds,
      );
    },

    async listMyStamps(customerId, input) {
      const { cards } = await redemptions.listCustomerStampCards({
        customerId,
        withinDays: input.expiringWithinDays,
        limit: input.limit,
        ...(input.merchantId !== undefined && { merchantId: input.merchantId }),
      });
      return { results: cards };
    },
  };
  return service;
}
