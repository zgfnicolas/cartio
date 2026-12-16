import type { AssistantToolName, MerchantLocation } from '@cartio/shared';
import {
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
} from '@cartio/shared';
import { z } from 'zod';

const toolLimitSchema = z.int().min(1).max(10).default(5);
const toolQuerySchema = z.string().trim().min(2).max(200);

// Momento pedido ("el domingo a la noche"): día de la semana (0 = domingo) u hoy/mañana, y hora.
// El servidor lo convierte con la zona de negocio (RN-40); el modelo no calcula fechas.
export const assistantMomentSchema = z.strictObject({
  day: z.union([z.literal('today'), z.literal('tomorrow'), z.int().min(0).max(6)]),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
});

// Filtros del comercio, comunes a la búsqueda de comercios y a la de platos (#276). Todos se
// resuelven en SQL: lo estructurado no sale del modelo (RN-30).
const merchantFiltersShape = {
  type: merchantTypeSchema.optional(),
  openNow: z.boolean().default(false),
  at: assistantMomentSchema.optional(),
  priceRanges: z.array(z.int().min(1).max(4)).min(1).max(4).optional(),
  services: z.array(merchantServiceSchema).min(1).max(6).optional(),
  paymentMethods: z.array(merchantPaymentMethodSchema).min(1).max(4).optional(),
  minScore: z.number().min(1).max(5).optional(),
};

export const ASSISTANT_MENU_SORTS = [
  'relevance',
  'price_asc',
  'price_desc',
  'score',
  'distance',
] as const;

export const searchMenuItemsToolInputSchema = z.strictObject({
  query: toolQuerySchema,
  maxPriceCents: z.int().nonnegative().optional(),
  minPriceCents: z.int().nonnegative().optional(),
  category: z.string().trim().min(2).max(60).optional(),
  sort: z.enum(ASSISTANT_MENU_SORTS).default('relevance'),
  ...merchantFiltersShape,
  near: z.boolean().default(false),
  limit: toolLimitSchema,
});

export const searchMerchantsToolInputSchema = z.strictObject({
  query: toolQuerySchema.optional(),
  ...merchantFiltersShape,
  near: z.boolean().default(false),
  limit: toolLimitSchema,
});

export const searchReviewsToolInputSchema = z.strictObject({
  query: toolQuerySchema,
  merchantId: z.uuid().optional(),
  limit: z.int().min(1).max(8).default(5),
});

export const getMerchantToolInputSchema = z.strictObject({
  merchantId: z.uuid(),
});

export type SearchMenuItemsToolInput = z.output<typeof searchMenuItemsToolInputSchema>;
export type SearchMerchantsToolInput = z.output<typeof searchMerchantsToolInputSchema>;
export type SearchReviewsToolInput = z.output<typeof searchReviewsToolInputSchema>;

export type AssistantMenuItemResult = {
  menuItemId: string;
  merchantId: string;
  merchantSlug: string;
  merchantName: string;
  name: string;
  description: string | null;
  priceCents: number;
  averageScore: number | null;
  reviewCount: number;
  isNew: boolean;
  adjustedScore: number;
  similarity: number;
  distanceMeters?: number;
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
  distanceMeters?: number;
};

export type AssistantReviewResult = {
  reviewId: string;
  merchantId: string;
  merchantName: string;
  title: string | null;
  excerpt: string;
  overall: number;
};

export type AssistantMerchantProfile = AssistantMerchantResult & {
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
    averageScore: number | null;
    reviewCount: number;
    isNew: boolean;
    adjustedScore: number;
  }>;
  menuTruncated: boolean;
};

export type AssistantToolServices = {
  searchMenuItems(
    this: void,
    input: SearchMenuItemsToolInput,
    location: MerchantLocation | undefined,
  ): Promise<{ results: AssistantMenuItemResult[] }>;
  searchMerchants(
    this: void,
    input: SearchMerchantsToolInput,
    location: MerchantLocation | undefined,
  ): Promise<{ results: AssistantMerchantResult[] }>;
  searchReviews(
    this: void,
    input: SearchReviewsToolInput,
  ): Promise<{ results: AssistantReviewResult[] }>;
  getMerchantProfile(this: void, merchantId: string): Promise<AssistantMerchantProfile | null>;
  getMerchantMenu(this: void, merchantId: string): Promise<AssistantMerchantMenu>;
};

// Una sola definición: el contrato del SSE vive en shared (#264).
export type { AssistantToolName };

export const ASSISTANT_TOOL_DEFINITIONS = [
  {
    name: 'search_menu_items',
    description:
      'Busca platos disponibles del menú. Acepta precio mínimo y máximo, categoría, orden y los filtros del comercio (tipo, abierto ahora o en un día y hora, rango de precios, servicios, medios de pago, puntaje mínimo).',
    parameters: searchMenuItemsToolInputSchema,
  },
  {
    name: 'search_merchants',
    description:
      'Busca comercios activos por nombre, tipo, horario (ahora o un día y hora), rango de precios, servicios, medios de pago, puntaje mínimo o cercanía.',
    parameters: searchMerchantsToolInputSchema,
  },
  {
    name: 'search_reviews',
    description: 'Busca reseñas publicadas relacionadas con un tema.',
    parameters: searchReviewsToolInputSchema,
  },
  {
    name: 'get_merchant',
    description: 'Obtiene la ficha pública y el menú disponible de un comercio activo.',
    parameters: getMerchantToolInputSchema,
  },
] as const;

export type AssistantToolExecution =
  | {
      ok: true;
      tool: 'search_menu_items';
      result: { results: AssistantMenuItemResult[] };
    }
  | {
      ok: true;
      tool: 'search_merchants';
      result: { results: AssistantMerchantResult[] };
    }
  | {
      ok: true;
      tool: 'search_reviews';
      result: { results: AssistantReviewResult[] };
    }
  | {
      ok: true;
      tool: 'get_merchant';
      result: { result: (AssistantMerchantProfile & AssistantMerchantMenu) | null };
    }
  | {
      ok: false;
      error:
        | 'unknown_tool'
        | 'invalid_arguments'
        | 'location_unavailable'
        | 'tool_unavailable'
        | 'tool_limit'
        | 'result_too_large'
        | 'context_limit';
    };

export type AssistantToolContext = {
  location?: MerchantLocation;
};

type AssistantToolOptions = {
  // Permite diagnóstico saneado; no registrar el error crudo ni los argumentos.
  onToolError?: (tool: AssistantToolName, error: unknown) => void;
};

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

  return {
    definitions: ASSISTANT_TOOL_DEFINITIONS,

    async execute(
      name: string,
      rawArguments: unknown,
      context: AssistantToolContext = {},
    ): Promise<AssistantToolExecution> {
      switch (name) {
        case 'search_menu_items': {
          const input = searchMenuItemsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          if (input.data.near && !context.location) {
            return { ok: false, error: 'location_unavailable' };
          }
          return executeSafely(
            name,
            () =>
              services.searchMenuItems(input.data, input.data.near ? context.location : undefined),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'search_merchants': {
          const input = searchMerchantsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          if (input.data.near && !context.location) {
            return { ok: false, error: 'location_unavailable' };
          }
          return executeSafely(
            name,
            () =>
              services.searchMerchants(input.data, input.data.near ? context.location : undefined),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'search_reviews': {
          const input = searchReviewsToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            () => services.searchReviews(input.data),
            (result) => ({ ok: true, tool: name, result }),
          );
        }
        case 'get_merchant': {
          const input = getMerchantToolInputSchema.safeParse(rawArguments);
          if (!input.success) return { ok: false, error: 'invalid_arguments' };
          return executeSafely(
            name,
            async () => {
              const merchant = await services.getMerchantProfile(input.data.merchantId);
              return merchant
                ? {
                    ...merchant,
                    ...(await services.getMerchantMenu(input.data.merchantId)),
                  }
                : null;
            },
            (result) => ({ ok: true, tool: name, result: { result } }),
          );
        }
        default:
          return { ok: false, error: 'unknown_tool' };
      }
    },
  };
}

export type AssistantToolExecutor = ReturnType<typeof createAssistantTools>;
