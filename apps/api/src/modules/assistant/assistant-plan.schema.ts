import { z } from 'zod';
import {
  ASSISTANT_MENU_SORTS,
  assistantMomentSchema,
  searchMenuItemsToolInputSchema,
} from './assistant-tools.ts';

// Plan de la pregunta (#276): lo primero que devuelve el modelo, validado con Zod. Es input no
// confiable: solo decide qué herramienta ejecuta el servidor y con qué filtros, y los datos
// siguen saliendo de la base (RN-30).
export const ASSISTANT_PLAN_INTENTS = [
  'dish',
  'merchant',
  'reviews',
  'merchant_info',
  'out_of_scope',
] as const;

const { shape } = searchMenuItemsToolInputSchema;

export const assistantPlanSchema = z.strictObject({
  intent: z.enum(ASSISTANT_PLAN_INTENTS),
  // Qué se busca ("milanesa", "parrilla", "café con medialunas").
  query: z.string().trim().min(2).max(200).optional(),
  // Nombre del comercio por el que se pregunta (intención merchant_info).
  merchantName: z.string().trim().min(2).max(100).optional(),
  filters: z
    .strictObject({
      type: shape.type,
      openNow: z.boolean().optional(),
      at: assistantMomentSchema.optional(),
      priceRanges: shape.priceRanges,
      services: shape.services,
      paymentMethods: shape.paymentMethods,
      minScore: shape.minScore,
      minPriceCents: shape.minPriceCents,
      maxPriceCents: shape.maxPriceCents,
      category: shape.category,
    })
    .default({}),
  sort: z.enum(ASSISTANT_MENU_SORTS).default('relevance'),
  near: z.boolean().default(false),
});

export type AssistantPlan = z.output<typeof assistantPlanSchema>;
