import type {
  AgentVocabulary,
  AssistantRecommendationSignals,
  AssistantToolName,
  MenuItemInsight,
  MerchantInsight,
  MerchantLocation,
  Place,
} from '@cartio/shared';
import {
  mealTimeSchema,
  menuItemTagSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
  occasionSchema,
  placeSlugSchema,
  querySpecReviewAspectSchema,
  querySpecScopeSchema,
  querySpecSoftPreferenceSchema,
  querySpecSortClauseSchema,
  serviceModeSchema,
  waitTimeSchema,
} from '@cartio/shared';
import { z } from 'zod';

const toolLimitSchema = z.int().min(1).max(10).default(5);
const toolQuerySchema = z.string().trim().min(2).max(200);
const maxMoneyCentsSchema = z.int().min(0).max(100_000_000);

// Momento pedido ("el domingo a la noche"): día de la semana (0 = domingo) u hoy/mañana, y hora.
// El servidor lo convierte con la zona de negocio (RN-40); el modelo no calcula fechas.
export const assistantMomentSchema = z.strictObject({
  day: z.union([z.literal('today'), z.literal('tomorrow'), z.int().min(0).max(6)]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

// Filtros duros de comercio compartidos entre `search_dishes` y `search_merchants` (#276, #332).
const merchantFiltersShape = {
  types: z.array(merchantTypeSchema).min(1).max(5).optional(),
  excludeTypes: z.array(merchantTypeSchema).min(1).max(5).optional(),
  excludeMerchantIds: z.array(z.uuid()).min(1).max(10).optional(),
  openNow: z.boolean().default(false),
  at: assistantMomentSchema.optional(),
  priceRanges: z.array(z.int().min(1).max(4)).min(1).max(4).optional(),
  services: z.array(merchantServiceSchema).min(1).max(6).optional(),
  paymentMethods: z.array(merchantPaymentMethodSchema).min(1).max(4).optional(),
  minScore: z.number().min(1).max(5).optional(),
  // `mine` limita la búsqueda a los comercios del propio cliente (#334). Es una palabra cerrada: el
  // servidor resuelve los ids con la sesión y el modelo nunca manda ids de "sus" comercios.
  scope: querySpecScopeSchema.optional(),
};

export const searchDishesToolInputSchema = z.strictObject({
  query: toolQuerySchema
    .optional()
    .describe('Qué quiere comer o tomar el cliente, en sus palabras'),
  maxPriceCents: maxMoneyCentsSchema.optional(),
  minPriceCents: maxMoneyCentsSchema.optional(),
  categories: z.array(z.string().trim().min(2).max(60)).min(1).max(10).optional(),
  excludeCategories: z.array(z.string().trim().min(2).max(60)).min(1).max(10).optional(),
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  excludeDietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  excludeTerms: z.array(z.string().trim().min(1).max(60)).min(1).max(12).optional(),
  ...merchantFiltersShape,
  placeSlug: placeSlugSchema.optional(),
  maxDistanceMeters: z.int().min(50).max(50_000).optional(),
  near: z.boolean().default(false),
  sort: zarraySortClauseOptional(),
  soft: z.array(querySpecSoftPreferenceSchema).max(8).optional(),
  limit: toolLimitSchema,
});

function zarraySortClauseOptional() {
  return z.array(querySpecSortClauseSchema).max(3).optional();
}

export const searchMerchantsToolInputSchema = z.strictObject({
  query: toolQuerySchema.optional().describe('Nombre o estilo de comercio buscado'),
  ...merchantFiltersShape,
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
  minAspectScore: z
    .strictObject({
      aspect: querySpecReviewAspectSchema,
      min: z.number().min(1).max(5),
    })
    .optional(),
  occasion: occasionSchema.optional(),
  mealTime: mealTimeSchema.optional(),
  serviceMode: serviceModeSchema.optional(),
  maxWaitTime: waitTimeSchema.optional(),
  maxSpendPerPersonCents: maxMoneyCentsSchema.optional(),
  hasReward: z.boolean().optional(),
  isNew: z.boolean().optional(),
  placeSlug: placeSlugSchema.optional(),
  maxDistanceMeters: z.int().min(50).max(50_000).optional(),
  near: z.boolean().default(false),
  sort: z.array(querySpecSortClauseSchema).max(3).optional(),
  soft: z.array(querySpecSoftPreferenceSchema).max(8).optional(),
  limit: toolLimitSchema,
});

export const searchReviewInsightsToolInputSchema = z.strictObject({
  query: toolQuerySchema.optional().describe('Tema o rasgo buscado en las reseñas'),
  merchantId: z.uuid().optional(),
  menuItemId: z.uuid().optional(),
  limit: z.int().min(1).max(8).default(5),
});

export const getMerchantDetailsToolInputSchema = z.strictObject({
  merchantId: z.uuid(),
});

export const getMenuToolInputSchema = z.strictObject({
  merchantId: z.uuid(),
  category: z.string().trim().min(2).max(60).optional(),
  dietaryTags: z.array(menuItemTagSchema).min(1).max(5).optional(),
});

export const compareMerchantsToolInputSchema = z.strictObject({
  merchantIds: z
    .array(z.uuid())
    .min(2)
    .max(4)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'los comercios a comparar no pueden repetirse',
    }),
});

export const findRewardsToolInputSchema = z.strictObject({
  query: z.string().trim().min(2).max(120).optional(),
  merchantId: z.uuid().optional(),
  merchantTypes: z.array(merchantTypeSchema).min(1).max(5).optional(),
  maxStampCost: z.int().min(1).max(50).optional(),
  limit: toolLimitSchema,
});

// Herramientas personales (#334, RN-30): NO declaran ningún campo de cliente. El id sale del contexto
// del servidor (la sesión); un `customerId` en los argumentos falla el parseo estricto.
export const myFavoritesToolInputSchema = z.strictObject({
  openNow: z.boolean().default(false),
  types: z.array(merchantTypeSchema).min(1).max(5).optional(),
  limit: toolLimitSchema,
});

export const myStampsToolInputSchema = z.strictObject({
  merchantId: z.uuid().optional(),
  expiringWithinDays: z.int().min(1).max(60).default(30),
  limit: toolLimitSchema,
});

export const resolvePlaceToolInputSchema = z.strictObject({
  name: z.string().trim().min(2).max(80).describe('Nombre o alias de la zona buscada'),
});

export const listVocabularyToolInputSchema = z.strictObject({});

export type SearchDishesToolInput = z.output<typeof searchDishesToolInputSchema>;
export type SearchMerchantsToolInput = z.output<typeof searchMerchantsToolInputSchema>;
export type SearchReviewInsightsToolInput = z.output<typeof searchReviewInsightsToolInputSchema>;
export type GetMerchantDetailsToolInput = z.output<typeof getMerchantDetailsToolInputSchema>;
export type GetMenuToolInput = z.output<typeof getMenuToolInputSchema>;
export type CompareMerchantsToolInput = z.output<typeof compareMerchantsToolInputSchema>;
export type FindRewardsToolInput = z.output<typeof findRewardsToolInputSchema>;
export type ResolvePlaceToolInput = z.output<typeof resolvePlaceToolInputSchema>;
export type MyFavoritesToolInput = z.output<typeof myFavoritesToolInputSchema>;
export type MyStampsToolInput = z.output<typeof myStampsToolInputSchema>;

export type AssistantMenuItemResult = {
  menuItemId: string;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  categoryName?: string | undefined;
  name: string;
  description: string | null;
  priceCents: number;
  tags?: z.infer<typeof menuItemTagSchema>[] | undefined;
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  adjustedScore: number;
  similarity: number;
  relevanceScore?: number | undefined;
  distanceMeters?: number | undefined;
  signals?: AssistantRecommendationSignals | undefined;
  /** Datos del comercio del plato, del servidor, para cruzar sin pedir la ficha (#276). */
  merchant?: {
    typeSlug: z.infer<typeof merchantTypeSchema>;
    priceRange: number;
    openNow: boolean;
    averageScore: number | null;
    reviewCount: number;
    isNew: boolean;
  };
};

export type AssistantMerchantResult = {
  merchantId: string;
  slug: string;
  name: string;
  typeSlug: z.infer<typeof merchantTypeSchema>;
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  adjustedScore: number;
  openNow: boolean;
  relevanceScore?: number | undefined;
  distanceMeters?: number | undefined;
  signals?: AssistantRecommendationSignals | undefined;
};

export type AssistantReviewResult = {
  reviewId: string;
  merchantId: string;
  merchantName: string;
  title: string | null;
  excerpt: string;
  overall: number;
};

export type AssistantReviewInsightsResult = {
  results: AssistantReviewResult[];
  merchantInsight?: MerchantInsight | undefined;
  menuItemInsight?: MenuItemInsight | undefined;
};

export type AssistantMerchantProfile = {
  merchantId: string;
  slug: string;
  name: string;
  typeSlug: z.infer<typeof merchantTypeSchema>;
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  adjustedScore: number;
  openNow: boolean;
  relevanceScore?: number | undefined;
  distanceMeters?: number | undefined;
  description: string | null;
  address: string;
  priceRange: number;
  services: string[];
  paymentMethods: string[];
  openingHours: Array<{ dayOfWeek: number; opensAt: string; closesAt: string }>;
};

export type AssistantMerchantMenu = {
  menuItems: Array<{
    menuItemId: string;
    categoryName: string;
    name: string;
    description: string | null;
    priceCents: number;
    tags: z.infer<typeof menuItemTagSchema>[];
    averageScore: number | null;
    reviewCount: number;
    isNew: boolean;
    adjustedScore: number;
  }>;
  menuTruncated: boolean;
};

export type AssistantMerchantDetails = AssistantMerchantProfile &
  AssistantMerchantMenu & {
    insight?: MerchantInsight | undefined;
    signals?: AssistantRecommendationSignals | undefined;
  };

export type AssistantComparedMerchant = {
  profile: AssistantMerchantProfile;
  insight?: MerchantInsight | undefined;
  signals?: AssistantRecommendationSignals | undefined;
};

export type AssistantRewardResult = {
  rewardId: string;
  name: string;
  description: string | null;
  stampCost: number;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  merchantTypeSlug: z.infer<typeof merchantTypeSchema>;
  menuItemId: string;
  menuItemName: string;
  menuItemPriceCents: number;
  menuItemAverageScore?: number | null | undefined;
  menuItemReviewCount?: number | undefined;
  menuItemAdjustedScore?: number | undefined;
  categoryName: string;
};

/** Cartón del propio cliente (#334, RN-06): solo perfil público del comercio y números del cliente. */
export type AssistantStampCardResult = {
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  merchantTypeSlug: z.infer<typeof merchantTypeSchema>;
  balance: number;
  expiringSoon: number;
  nextExpirationAt: string | null;
  rewards: { rewardId: string; name: string; stampCost: number; stampsNeeded: number }[];
};

export type AssistantToolServices = {
  // `restrictToMerchantIds` lo pone el ejecutor con `scope: 'mine'` (#334): nunca viene del modelo.
  searchDishes(
    this: void,
    input: SearchDishesToolInput,
    location: MerchantLocation | undefined,
    restrictToMerchantIds?: readonly string[],
  ): Promise<{ results: AssistantMenuItemResult[] }>;
  searchMerchants(
    this: void,
    input: SearchMerchantsToolInput,
    location: MerchantLocation | undefined,
    restrictToMerchantIds?: readonly string[],
  ): Promise<{ results: AssistantMerchantResult[] }>;
  /** Los comercios del propio cliente: favoritos activos y donde tiene sellos vigentes (#334). */
  listMyMerchantIds(this: void, customerId: string): Promise<string[]>;
  listMyFavorites(
    this: void,
    customerId: string,
    input: MyFavoritesToolInput,
    location: MerchantLocation | undefined,
  ): Promise<{ results: AssistantMerchantResult[] }>;
  listMyStamps(
    this: void,
    customerId: string,
    input: MyStampsToolInput,
  ): Promise<{ results: AssistantStampCardResult[] }>;
  searchReviewInsights(
    this: void,
    input: SearchReviewInsightsToolInput,
  ): Promise<AssistantReviewInsightsResult>;
  getMerchantDetails(this: void, merchantId: string): Promise<AssistantMerchantDetails | null>;
  getMenu(
    this: void,
    input: GetMenuToolInput,
  ): Promise<(AssistantMerchantMenu & { merchantId: string }) | null>;
  compareMerchants(
    this: void,
    input: CompareMerchantsToolInput,
  ): Promise<{ merchants: AssistantComparedMerchant[]; truncated: boolean }>;
  findRewards(
    this: void,
    input: FindRewardsToolInput,
  ): Promise<{ results: AssistantRewardResult[] }>;
  resolvePlace(this: void, name: string): Promise<{ matches: Place[] }>;
  listVocabulary(this: void): Promise<{ vocabulary: AgentVocabulary; truncated: boolean }>;
};

// Una sola definición: el contrato del SSE vive en shared (#264).
export type { AssistantToolName };

export const ASSISTANT_TOOL_DEFINITIONS = [
  {
    name: 'search_dishes',
    description:
      'Busca platos disponibles en comercios activos con filtros duros (dieta: vegan, vegetarian, gluten_free, lactose_free, spicy; precio en centavos; categorías; exclusiones; horario; servicios; pagos; placeSlug o cercanía) y ranking multicriterio.',
    parameters: searchDishesToolInputSchema,
  },
  {
    name: 'search_merchants',
    description:
      'Busca comercios activos por tipo (restaurant, cafe, ice_cream_shop, fast_food, bakery), exclusiones, dieta, horario, servicios (wifi, takeaway, delivery, outdoor_seating, reservations, accessible), pagos, insights de reseñas (food/service/ambience/cleanliness/valueForMoney, ocasión, espera) y cercanía.',
    parameters: searchMerchantsToolInputSchema,
  },
  {
    name: 'search_review_insights',
    description:
      'Busca reseñas publicadas anonimizadas sobre un tema, comercio o plato puntual, acompañadas de sus métricas agregadas (insights).',
    parameters: searchReviewInsightsToolInputSchema,
  },
  {
    name: 'get_merchant_details',
    description:
      'Obtiene la ficha pública completa de un comercio activo: horarios, servicios, pagos, métricas de reseñas (insights) y resumen del menú.',
    parameters: getMerchantDetailsToolInputSchema,
  },
  {
    name: 'get_menu',
    description:
      'Lista los platos disponibles del menú de un comercio activo, con filtro opcional por categoría o etiquetas alimentarias (dietaryTags).',
    parameters: getMenuToolInputSchema,
  },
  {
    name: 'compare_merchants',
    description:
      'Compara de 2 a 4 comercios activos lado a lado con perfil público, servicios, pagos, horarios, métricas agregadas e insights.',
    parameters: compareMerchantsToolInputSchema,
  },
  {
    name: 'find_rewards',
    description:
      'Busca recompensas activas vigentes por producto, tipo de comercio o costo máximo en sellos.',
    parameters: findRewardsToolInputSchema,
  },
  {
    name: 'resolve_place',
    description:
      'Resuelve una zona o punto de referencia conocido del catálogo (ej. Costanera, Peatonal Junín, Parque Mitre) a su slug, centro geográfico y radio en metros.',
    parameters: resolvePlaceToolInputSchema,
  },
  {
    name: 'list_vocabulary',
    description:
      'Devuelve el vocabulario cerrado del catálogo (tipos, categorías vigentes, dieta, servicios, pagos y lugares) cuando el pedido es vago.',
    parameters: listVocabularyToolInputSchema,
  },
  {
    name: 'my_favorites',
    description:
      'Los comercios favoritos activos del cliente de la sesión, con puntaje y si están abiertos ahora. Úsala para "mis favoritos" o "mis lugares". No recibe ningún dato del cliente: sale de la sesión.',
    parameters: myFavoritesToolInputSchema,
  },
  {
    name: 'my_stamps',
    description:
      'Los sellos vigentes del cliente de la sesión por comercio: cuántos tiene, cuántos le faltan para cada recompensa y cuántos vencen pronto. Úsala para "¿dónde me falta poco?" o "¿qué sellos se me vencen?". No recibe ningún dato del cliente: sale de la sesión.',
    parameters: myStampsToolInputSchema,
  },
] as const;

export type AssistantToolExecution =
  | {
      ok: true;
      tool: 'search_dishes';
      result: { results: AssistantMenuItemResult[] };
    }
  | {
      ok: true;
      tool: 'search_merchants';
      result: { results: AssistantMerchantResult[] };
    }
  | {
      ok: true;
      tool: 'search_review_insights';
      result: AssistantReviewInsightsResult;
    }
  | {
      ok: true;
      tool: 'get_merchant_details';
      result: { result: AssistantMerchantDetails | null };
    }
  | {
      ok: true;
      tool: 'get_menu';
      result: { result: (AssistantMerchantMenu & { merchantId: string }) | null };
    }
  | {
      ok: true;
      tool: 'compare_merchants';
      result: { merchants: AssistantComparedMerchant[]; truncated: boolean };
    }
  | {
      ok: true;
      tool: 'find_rewards';
      result: { results: AssistantRewardResult[] };
    }
  | {
      ok: true;
      tool: 'my_favorites';
      result: { results: AssistantMerchantResult[] };
    }
  | {
      ok: true;
      tool: 'my_stamps';
      result: { results: AssistantStampCardResult[] };
    }
  | {
      ok: true;
      tool: 'resolve_place';
      result: { matches: Place[] };
    }
  | {
      ok: true;
      tool: 'list_vocabulary';
      result: { vocabulary: AgentVocabulary; truncated: boolean };
    }
  | {
      ok: false;
      error:
        | 'unknown_tool'
        | 'invalid_arguments'
        | 'location_unavailable'
        | 'personal_data_unavailable'
        | 'no_personal_data'
        | 'tool_unavailable'
        | 'tool_limit'
        | 'result_too_large'
        | 'context_limit';
    };

export type AssistantToolContext = {
  location?: MerchantLocation | undefined;
  /** El cliente de la sesión (#334): lo pone el servidor; ningún argumento del modelo lo reemplaza. */
  customerId?: string | undefined;
};

type AssistantToolOptions = {
  // Permite diagnóstico saneado; no registrar el error crudo ni los argumentos.
  onToolError?: ((tool: AssistantToolName, error: unknown) => void) | undefined;
};

const NO_PERSONAL_DATA: AssistantToolExecution = { ok: false, error: 'no_personal_data' };

function requiresReliableLocation(
  input: Pick<SearchDishesToolInput, 'near' | 'placeSlug' | 'sort'>,
): boolean {
  if (input.placeSlug) return false;
  return input.near || input.sort?.[0]?.by === 'distance';
}

export function createAssistantTools(
  services: AssistantToolServices,
  { onToolError }: AssistantToolOptions = {},
) {
  async function executeSafely<T>(
    tool: AssistantToolName,
    operation: () => Promise<T>,
    result: (value: T) => AssistantToolExecution,
  ): Promise<AssistantToolExecution> {
    try {
      return result(await operation());
    } catch (error) {
      onToolError?.(tool, error);
      return { ok: false, error: 'tool_unavailable' };
    }
  }

  // Una consulta extra, solo cuando ya no hay resultados: distingue "no tenés nada" (`null`) de
  // "no hay coincidencias" (resultado vacío).
  async function orNullWithoutPersonalData<T extends { results: unknown[] }>(
    found: T,
    customerId: string,
  ): Promise<T | null> {
    if (found.results.length > 0) return found;
    return (await services.listMyMerchantIds(customerId)).length > 0 ? found : null;
  }

  return {
    definitions: ASSISTANT_TOOL_DEFINITIONS,

    async execute(
      name: string,
      rawArguments: unknown,
      context: AssistantToolContext = {},
    ): Promise<AssistantToolExecution> {
      switch (name) {
        case 'search_dishes': {
          const input = searchDishesToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          if (requiresReliableLocation(input.data) && !context.location) {
            return { ok: false, error: 'location_unavailable' };
          }
          const { customerId } = context;
          if (input.data.scope === 'mine' && !customerId) {
            return { ok: false, error: 'personal_data_unavailable' };
          }
          return executeSafely(
            name,
            async () => {
              if (input.data.scope !== 'mine' || !customerId) {
                return services.searchDishes(input.data, context.location);
              }
              const mine = await services.listMyMerchantIds(customerId);
              // Sin favoritos ni sellos no hay "sus comercios" donde buscar: no se consulta nada.
              if (mine.length === 0) return null;
              return services.searchDishes(input.data, context.location, mine);
            },
            (result) => (result === null ? NO_PERSONAL_DATA : { ok: true, tool: name, result }),
          );
        }
        case 'search_merchants': {
          const input = searchMerchantsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          if (requiresReliableLocation(input.data) && !context.location) {
            return { ok: false, error: 'location_unavailable' };
          }
          const { customerId } = context;
          if (input.data.scope === 'mine' && !customerId) {
            return { ok: false, error: 'personal_data_unavailable' };
          }
          return executeSafely(
            name,
            async () => {
              if (input.data.scope !== 'mine' || !customerId) {
                return services.searchMerchants(input.data, context.location);
              }
              const mine = await services.listMyMerchantIds(customerId);
              // Sin favoritos ni sellos no hay "sus comercios" donde buscar: no se consulta nada.
              if (mine.length === 0) return null;
              return services.searchMerchants(input.data, context.location, mine);
            },
            (result) => (result === null ? NO_PERSONAL_DATA : { ok: true, tool: name, result }),
          );
        }
        case 'my_favorites': {
          const input = myFavoritesToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          const { customerId } = context;
          if (!customerId) return { ok: false, error: 'personal_data_unavailable' };
          return executeSafely(
            name,
            async () => {
              const found = await services.listMyFavorites(
                customerId,
                input.data,
                context.location,
              );
              return orNullWithoutPersonalData(found, customerId);
            },
            (result) => (result === null ? NO_PERSONAL_DATA : { ok: true, tool: name, result }),
          );
        }
        case 'my_stamps': {
          const input = myStampsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          const { customerId } = context;
          if (!customerId) return { ok: false, error: 'personal_data_unavailable' };
          return executeSafely(
            name,
            async () => {
              const found = await services.listMyStamps(customerId, input.data);
              return orNullWithoutPersonalData(found, customerId);
            },
            (result) => (result === null ? NO_PERSONAL_DATA : { ok: true, tool: name, result }),
          );
        }
        case 'search_review_insights': {
          const input = searchReviewInsightsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.searchReviewInsights(input.data),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'get_merchant_details': {
          const input = getMerchantDetailsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.getMerchantDetails(input.data.merchantId),
            (result) => ({ ok: true, tool: name, result: { result } }),
          );
        }
        case 'get_menu': {
          const input = getMenuToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.getMenu(input.data),
            (result) => ({ ok: true, tool: name, result: { result } }),
          );
        }
        case 'compare_merchants': {
          const input = compareMerchantsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.compareMerchants(input.data),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'find_rewards': {
          const input = findRewardsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.findRewards(input.data),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'resolve_place': {
          const input = resolvePlaceToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.resolvePlace(input.data.name),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'list_vocabulary': {
          const input = listVocabularyToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.listVocabulary(),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        default:
          return { ok: false, error: 'unknown_tool' };
      }
    },
  };
}

export type AssistantToolExecutor = ReturnType<typeof createAssistantTools>;
