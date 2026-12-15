import type { MerchantLocation } from '@cartio/shared';
import type { MenuAssistantService } from '../menu/menu-assistant.service.ts';
import type { MerchantAssistantService } from '../merchants/merchants-assistant.service.ts';
import type {
  AssistantMenuItemResult,
  AssistantToolServices,
  SearchMenuItemsToolInput,
} from './assistant-tools.ts';

type Dependencies = {
  menu: Pick<MenuAssistantService, 'searchItems'>;
  merchants: Pick<MerchantAssistantService, 'search' | 'findEligibleMerchantIds' | 'getSummaries'>;
};

/**
 * Compone los servicios de menú y de comercios para las preguntas cruzadas (#276): los módulos
 * se usan por su servicio, nunca por su repositorio. Primero se resuelven los comercios que
 * cumplen los filtros del comercio (tipo, horario, servicios…), después se buscan los platos
 * solo en ellos y, al final, cada plato trae los datos de su comercio.
 */
export function createAssistantSearchService({
  menu,
  merchants,
}: Dependencies): Pick<AssistantToolServices, 'searchMenuItems' | 'searchMerchants'> {
  return {
    async searchMenuItems(input: SearchMenuItemsToolInput, location: MerchantLocation | undefined) {
      const merchantIds = await merchants.findEligibleMerchantIds(
        {
          openNow: input.openNow,
          near: input.near,
          ...(input.type !== undefined && { type: input.type }),
          ...(input.at !== undefined && { at: input.at }),
          ...(input.minScore !== undefined && { minScore: input.minScore }),
          ...(input.priceRanges !== undefined && { priceRanges: input.priceRanges }),
          ...(input.services !== undefined && { services: input.services }),
          ...(input.paymentMethods !== undefined && { paymentMethods: input.paymentMethods }),
        },
        location,
      );

      const { results } = await menu.searchItems(
        {
          query: input.query,
          near: input.near,
          limit: input.limit,
          sort: input.sort,
          ...(input.maxPriceCents !== undefined && { maxPriceCents: input.maxPriceCents }),
          ...(input.minPriceCents !== undefined && { minPriceCents: input.minPriceCents }),
          ...(input.category !== undefined && { category: input.category }),
          ...(merchantIds !== undefined && { merchantIds }),
        },
        location,
      );

      const summaries = await merchants.getSummaries([
        ...new Set(results.map((result) => result.merchantId)),
      ]);
      return {
        results: results.map((result): AssistantMenuItemResult => {
          const merchant = summaries.get(result.merchantId);
          return merchant ? { ...result, merchant } : result;
        }),
      };
    },

    searchMerchants: (input, location) =>
      merchants.search(
        {
          openNow: input.openNow,
          near: input.near,
          limit: input.limit,
          ...(input.query !== undefined && { query: input.query }),
          ...(input.type !== undefined && { type: input.type }),
          ...(input.at !== undefined && { at: input.at }),
          ...(input.minScore !== undefined && { minScore: input.minScore }),
          ...(input.priceRanges !== undefined && { priceRanges: input.priceRanges }),
          ...(input.services !== undefined && { services: input.services }),
          ...(input.paymentMethods !== undefined && { paymentMethods: input.paymentMethods }),
        },
        location,
      ),
  };
}
