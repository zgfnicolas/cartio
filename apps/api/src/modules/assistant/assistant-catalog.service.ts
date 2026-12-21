import {
  AGENT_CATALOG_MAX_RESULT_BYTES,
  AGENT_CATALOG_MAX_VOCABULARY_ITEMS,
  fitItemsWithinByteBudget,
  utf8ByteLength,
  type AgentVocabulary,
  type MenuItemInsight,
  type MerchantInsight,
  type Place,
} from '@cartio/shared';
import {
  MAX_MENU_ITEM_INSIGHTS_ROWS,
  MAX_MERCHANT_INSIGHTS_ROWS,
  type AssistantCatalogRepository,
  type FindMenuItemInsightsFilter,
} from './assistant-catalog.repository.ts';
import {
  buildAgentVocabularyFromEntries,
  toMenuCategoryVocabulary,
  toMenuItemInsight,
  toMerchantInsight,
  toPlace,
} from './assistant-catalog.rules.ts';

export type AssistantCatalogServiceDeps = {
  repository: Pick<
    AssistantCatalogRepository,
    'findMerchantInsights' | 'findMenuItemInsights' | 'listPlaces' | 'listActiveMenuCategoryNames'
  >;
};

export function createAssistantCatalogService({ repository }: AssistantCatalogServiceDeps) {
  return {
    async getMerchantInsights(options?: {
      merchantIds?: readonly string[];
      maxBytes?: number;
    }): Promise<{ items: MerchantInsight[]; truncated: boolean; bytes: number }> {
      const rows = await repository.findMerchantInsights(options?.merchantIds);
      const overRowLimit = rows.length > MAX_MERCHANT_INSIGHTS_ROWS;
      const boundedRows = rows.slice(0, MAX_MERCHANT_INSIGHTS_ROWS);
      const parsed = boundedRows.map(toMerchantInsight);
      const fitted = fitItemsWithinByteBudget(
        parsed,
        options?.maxBytes ?? AGENT_CATALOG_MAX_RESULT_BYTES,
      );
      return {
        items: fitted.items,
        truncated: overRowLimit || fitted.truncated,
        bytes: fitted.bytes,
      };
    },

    async getMenuItemInsights(
      options?: FindMenuItemInsightsFilter & { maxBytes?: number },
    ): Promise<{ items: MenuItemInsight[]; truncated: boolean; bytes: number }> {
      const rows = await repository.findMenuItemInsights({
        merchantId: options?.merchantId,
        menuItemIds: options?.menuItemIds,
      });
      const overRowLimit = rows.length > MAX_MENU_ITEM_INSIGHTS_ROWS;
      const boundedRows = rows.slice(0, MAX_MENU_ITEM_INSIGHTS_ROWS);
      const parsed = boundedRows.map(toMenuItemInsight);
      const fitted = fitItemsWithinByteBudget(
        parsed,
        options?.maxBytes ?? AGENT_CATALOG_MAX_RESULT_BYTES,
      );
      return {
        items: fitted.items,
        truncated: overRowLimit || fitted.truncated,
        bytes: fitted.bytes,
      };
    },

    async listPlaces(options?: {
      maxBytes?: number;
    }): Promise<{ items: Place[]; truncated: boolean; bytes: number }> {
      const rows = await repository.listPlaces();
      const overRowLimit = rows.length > AGENT_CATALOG_MAX_VOCABULARY_ITEMS;
      const boundedRows = rows.slice(0, AGENT_CATALOG_MAX_VOCABULARY_ITEMS);
      const fitted = fitItemsWithinByteBudget(
        boundedRows.map(toPlace),
        options?.maxBytes ?? AGENT_CATALOG_MAX_RESULT_BYTES,
      );
      return {
        items: fitted.items,
        truncated: overRowLimit || fitted.truncated,
        bytes: fitted.bytes,
      };
    },

    async getVocabulary(options?: {
      maxBytes?: number;
    }): Promise<{ vocabulary: AgentVocabulary; truncated: boolean; bytes: number }> {
      const maxBytes = options?.maxBytes ?? AGENT_CATALOG_MAX_RESULT_BYTES;
      const [categoryNames, placeRows] = await Promise.all([
        repository.listActiveMenuCategoryNames(),
        repository.listPlaces(),
      ]);
      const parsedPlaces = placeRows.map(toPlace);
      const allCategories = toMenuCategoryVocabulary(categoryNames, Number.POSITIVE_INFINITY);
      const trimmedCategories = allCategories.slice(0, AGENT_CATALOG_MAX_VOCABULARY_ITEMS);
      const boundedPlaces = parsedPlaces.slice(0, AGENT_CATALOG_MAX_VOCABULARY_ITEMS);
      const overMaxItems =
        parsedPlaces.length > AGENT_CATALOG_MAX_VOCABULARY_ITEMS ||
        allCategories.length > AGENT_CATALOG_MAX_VOCABULARY_ITEMS;

      const fullVocabulary = buildAgentVocabularyFromEntries(trimmedCategories, boundedPlaces);
      const fullBytes = utf8ByteLength(JSON.stringify(fullVocabulary));
      if (fullBytes <= maxBytes) {
        return {
          vocabulary: fullVocabulary,
          truncated: overMaxItems,
          bytes: fullBytes,
        };
      }

      const emptyPlacesVocab: AgentVocabulary = { ...fullVocabulary, places: [] };
      const baseBytes = utf8ByteLength(JSON.stringify(emptyPlacesVocab));
      if (baseBytes <= maxBytes) {
        const placesBudget = maxBytes - baseBytes + 2;
        const fittedPlaces = fitItemsWithinByteBudget(boundedPlaces, placesBudget);
        const boundedVocabulary: AgentVocabulary = {
          ...fullVocabulary,
          places: fittedPlaces.items,
        };
        const boundedBytes = utf8ByteLength(JSON.stringify(boundedVocabulary));
        return {
          vocabulary: boundedVocabulary,
          truncated: boundedBytes > maxBytes || fittedPlaces.truncated || overMaxItems,
          bytes: boundedBytes,
        };
      }

      // Si incluso sin lugares el presupuesto no alcanza, recortamos también categorías dinámicas.
      const emptyDynamicVocab: AgentVocabulary = {
        ...fullVocabulary,
        menuCategories: [],
        places: [],
      };
      const staticOnlyBytes = utf8ByteLength(JSON.stringify(emptyDynamicVocab));
      const categoriesBudget = Math.max(0, maxBytes - staticOnlyBytes + 2);
      const fittedCategories = fitItemsWithinByteBudget(trimmedCategories, categoriesBudget);
      const boundedVocabulary: AgentVocabulary = {
        ...emptyDynamicVocab,
        menuCategories: fittedCategories.items,
      };
      const boundedBytes = utf8ByteLength(JSON.stringify(boundedVocabulary));
      return {
        vocabulary: boundedVocabulary,
        truncated:
          boundedBytes > maxBytes ||
          fittedCategories.truncated ||
          parsedPlaces.length > 0 ||
          overMaxItems,
        bytes: boundedBytes,
      };
    },
  };
}

export type AssistantCatalogService = ReturnType<typeof createAssistantCatalogService>;
