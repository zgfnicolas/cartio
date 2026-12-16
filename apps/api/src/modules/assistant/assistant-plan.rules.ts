import { byteLength } from './assistant-loop.rules.ts';
import { assistantPlanSchema, type AssistantPlan } from './assistant-plan.schema.ts';

export const MAX_PLAN_BYTES = 2_048;
const PLAN_RESULT_LIMIT = 5;

// Los modelos escriben `null` donde no hay valor; para el esquema es lo mismo que omitirlo.
function dropNulls(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(dropNulls);
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== null)
        .map(([key, entry]) => [key, dropNulls(entry)]),
    );
  }
  return value;
}

/** El plan del modelo, o `undefined` si no es JSON o no cumple el esquema (el bucle degrada). */
export function parsePlan(content: string | null): AssistantPlan | undefined {
  if (content === null || byteLength(content) > MAX_PLAN_BYTES) return undefined;
  try {
    const result = assistantPlanSchema.safeParse(dropNulls(JSON.parse(content)));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export type PlannedToolCall = { name: string; arguments: Record<string, unknown> };

// RN-30: el plan del modelo solo elige herramienta y filtros; los datos salen de la herramienta.
/**
 * Traduce el plan a la herramienta que ejecuta el servidor. Los argumentos igual pasan por el
 * esquema de la herramienta: un plan con filtros inválidos se rechaza ahí, no acá.
 * `out_of_scope` no ejecuta nada.
 */
export function planToToolCall(plan: AssistantPlan, question: string): PlannedToolCall | undefined {
  const { filters } = plan;
  const merchantFilters = {
    ...(filters.type !== undefined && { type: filters.type }),
    ...(filters.openNow !== undefined && { openNow: filters.openNow }),
    ...(filters.at !== undefined && { at: filters.at }),
    ...(filters.priceRanges !== undefined && { priceRanges: filters.priceRanges }),
    ...(filters.services !== undefined && { services: filters.services }),
    ...(filters.paymentMethods !== undefined && { paymentMethods: filters.paymentMethods }),
    ...(filters.minScore !== undefined && { minScore: filters.minScore }),
  };

  switch (plan.intent) {
    case 'out_of_scope':
      return undefined;
    case 'dish':
      return {
        name: 'search_menu_items',
        arguments: {
          // Sin consulta, la categoría o, al final, la pregunta entera.
          query: plan.query ?? filters.category ?? question,
          ...merchantFilters,
          ...(filters.minPriceCents !== undefined && { minPriceCents: filters.minPriceCents }),
          ...(filters.maxPriceCents !== undefined && { maxPriceCents: filters.maxPriceCents }),
          ...(filters.category !== undefined && { category: filters.category }),
          sort: plan.sort,
          near: plan.near,
          limit: PLAN_RESULT_LIMIT,
        },
      };
    case 'merchant':
      return {
        name: 'search_merchants',
        arguments: {
          ...(plan.query !== undefined && { query: plan.query }),
          ...merchantFilters,
          near: plan.near,
          limit: PLAN_RESULT_LIMIT,
        },
      };
    case 'reviews':
      return {
        name: 'search_reviews',
        arguments: { query: plan.query ?? question, limit: PLAN_RESULT_LIMIT },
      };
    case 'merchant_info':
      return {
        name: 'search_merchants',
        arguments: { query: plan.merchantName ?? plan.query ?? question, near: false, limit: 3 },
      };
  }
}

// RN-31: define cuándo se gastan las rondas 2 y 3 (máximo tres rondas en total).
/**
 * Después de la herramienta del plan, ¿el modelo puede afinar con más rondas? Solo si hace falta:
 * una pregunta sobre un comercio (sigue con `get_merchant`) o una búsqueda que no trajo nada
 * (puede reintentar con otros términos). Si ya hay resultados, se responde: ahorra una llamada.
 */
export function needsRefinement(
  plan: AssistantPlan,
  resultCount: number,
  failed: boolean,
): boolean {
  return plan.intent === 'merchant_info' || failed || resultCount === 0;
}
