import { z } from 'zod';
import { menuItemTagSchema } from './menu.ts';
import {
  merchantLocationSchema,
  merchantPaymentMethodSchema,
  merchantServiceSchema,
  merchantTypeSchema,
} from './merchants.ts';
import {
  mealTimeSchema,
  occasionSchema,
  reviewTagSchema,
  serviceModeSchema,
  waitTimeSchema,
} from './reviews.ts';

export const AGENT_CATALOG_MAX_CATEGORIES = 30;
export const AGENT_CATALOG_MAX_VOCABULARY_ITEMS = 200;
export const AGENT_CATALOG_MAX_ALIASES = 20;

// Presupuestos y umbrales para exponer agregados al agente sin desbordar contexto ni filtrar PII (RN-30, RN-42).
export const AGENT_CATALOG_MAX_RESULT_BYTES = 16_384;
export const AGENT_CATALOG_MAX_COMMENT_CHARS = 240;
export const AGENT_CATALOG_MAX_ITEM_COMMENTS = 2;
export const AGENT_INSIGHT_TRAIT_MIN_REVIEWS = 3;
export const AGENT_INSIGHT_TRAIT_MIN_RATIO = 0.3;

export const vocabularyEntrySchema = z.strictObject({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(80),
  aliases: z.array(z.string().min(1).max(60)).max(AGENT_CATALOG_MAX_ALIASES),
});

export type VocabularyEntry = z.infer<typeof vocabularyEntrySchema>;

export const placeSlugSchema = z
  .string()
  .regex(/^[a-z0-9-]+$/)
  .min(2)
  .max(80);

export const placeSchema = z.strictObject({
  id: z.uuid(),
  slug: placeSlugSchema,
  name: z.string().min(2).max(80),
  aliases: z.array(z.string().min(1).max(80)).max(AGENT_CATALOG_MAX_ALIASES),
  center: merchantLocationSchema,
  radiusMeters: z.int().min(100).max(20_000),
});

export type Place = z.infer<typeof placeSchema>;

export const reviewTagStatSchema = z.strictObject({
  tag: reviewTagSchema,
  count: z.int().min(0),
  ratio: z.number().min(0).max(1),
});

export type ReviewTagStat = z.infer<typeof reviewTagStatSchema>;

function distributionCountSchema<T extends z.ZodType<string>>(enumSchema: T) {
  return z.strictObject({
    value: enumSchema,
    count: z.int().min(1),
    ratio: z.number().min(0).max(1),
  });
}

export const merchantRewardSummarySchema = z.strictObject({
  activeCount: z.int().min(0),
  cheapest: z
    .strictObject({
      menuItemId: z.uuid(),
      name: z.string().min(1).max(80),
      stampCost: z.int().min(1).max(50),
    })
    .nullable(),
});

export type MerchantRewardSummary = z.infer<typeof merchantRewardSummarySchema>;

export const merchantInsightSchema = z.strictObject({
  merchantId: z.uuid(),
  publishedReviewCount: z.int().min(0),
  recentReviews90d: z.int().min(0),
  aspectAverages: z.strictObject({
    food: z.number().min(1).max(5).nullable(),
    service: z.number().min(1).max(5).nullable(),
    ambience: z.number().min(1).max(5).nullable(),
    cleanliness: z.number().min(1).max(5).nullable(),
    valueForMoney: z.number().min(1).max(5).nullable(),
  }),
  wouldReturnRate: z.number().min(0).max(1).nullable(),
  reviewTagStats: z.array(reviewTagStatSchema).max(7),
  featuredTraits: z.array(reviewTagSchema).max(7),
  occasions: z.array(distributionCountSchema(occasionSchema)).max(5),
  mealTimes: z.array(distributionCountSchema(mealTimeSchema)).max(5),
  serviceModes: z.array(distributionCountSchema(serviceModeSchema)).max(3),
  medianSpendPerPersonCents: z.int().min(0).nullable(),
  typicalWaitTime: waitTimeSchema.nullable(),
  menuPrices: z.strictObject({
    minCents: z.int().min(0).nullable(),
    medianCents: z.int().min(0).nullable(),
    maxCents: z.int().min(0).nullable(),
  }),
  dietaryTagCounts: z.strictObject({
    gluten_free: z.int().min(0),
    vegan: z.int().min(0),
    vegetarian: z.int().min(0),
    spicy: z.int().min(0),
    lactose_free: z.int().min(0),
  }),
  categories: z.array(z.string().min(1).max(60)).max(AGENT_CATALOG_MAX_CATEGORIES),
  rewards: merchantRewardSummarySchema,
});

export type MerchantInsight = z.infer<typeof merchantInsightSchema>;

export const menuItemInsightSchema = z.strictObject({
  menuItemId: z.uuid(),
  merchantId: z.uuid(),
  tags: z.array(menuItemTagSchema).max(5),
  available: z.boolean(),
  priceCents: z.int().min(0),
  scoreSum: z.int().min(0),
  reviewCount: z.int().min(0),
  // RN-15: puntaje ajustado del producto.
  adjustedScore: z.number().min(0).max(5),
  recommendRate: z.number().min(0).max(1).nullable(),
  // RN-42: solo comentarios anonimizados (hasta 2), acotados para el agente.
  recentCommentsRedacted: z
    .array(z.string().min(1).max(AGENT_CATALOG_MAX_COMMENT_CHARS))
    .max(AGENT_CATALOG_MAX_ITEM_COMMENTS),
});

export type MenuItemInsight = z.infer<typeof menuItemInsightSchema>;

export const agentVocabularySchema = z.strictObject({
  merchantTypes: z.array(vocabularyEntrySchema),
  menuCategories: z.array(vocabularyEntrySchema).max(AGENT_CATALOG_MAX_VOCABULARY_ITEMS),
  menuItemTags: z.array(vocabularyEntrySchema),
  reviewTags: z.array(vocabularyEntrySchema),
  services: z.array(vocabularyEntrySchema),
  paymentMethods: z.array(vocabularyEntrySchema),
  occasions: z.array(vocabularyEntrySchema),
  mealTimes: z.array(vocabularyEntrySchema),
  serviceModes: z.array(vocabularyEntrySchema),
  waitTimes: z.array(vocabularyEntrySchema),
  places: z.array(placeSchema).max(AGENT_CATALOG_MAX_VOCABULARY_ITEMS),
});

export type AgentVocabulary = z.infer<typeof agentVocabularySchema>;

type VocabularyMeta = {
  label: string;
  aliases: readonly string[];
};

function entriesFromEnum<T extends string>(
  keys: readonly T[],
  metaByKey: Readonly<Record<T, VocabularyMeta>>,
): VocabularyEntry[] {
  return keys.map((key) => ({
    key,
    label: metaByKey[key].label,
    aliases: [...metaByKey[key].aliases],
  }));
}

const MERCHANT_TYPE_META: Readonly<Record<z.infer<typeof merchantTypeSchema>, VocabularyMeta>> = {
  restaurant: {
    label: 'Restaurante',
    aliases: ['restaurante', 'resto', 'bodegón', 'bodegon', 'parrilla', 'comedor'],
  },
  cafe: {
    label: 'Cafetería',
    aliases: ['cafetería', 'cafeteria', 'café', 'cafe', 'confitería', 'confiteria'],
  },
  ice_cream_shop: {
    label: 'Heladería',
    aliases: ['heladería', 'heladeria', 'helado', 'helados', 'gelato'],
  },
  fast_food: {
    label: 'Comida rápida',
    aliases: ['comida rápida', 'comida rapida', 'hamburguesería', 'hamburgueseria', 'panchería'],
  },
  bakery: {
    label: 'Panadería',
    aliases: ['panadería', 'panaderia', 'pastelería', 'pasteleria', 'chipería', 'chiperia'],
  },
};

const MENU_ITEM_TAG_META: Readonly<Record<z.infer<typeof menuItemTagSchema>, VocabularyMeta>> = {
  gluten_free: {
    label: 'Sin TACC',
    aliases: ['sin tacc', 'celíaco', 'celiaco', 'sin gluten', 'apto celíacos', 'apto celiacos'],
  },
  vegan: {
    label: 'Vegano',
    aliases: ['vegano', 'vegana', 'vegan', 'plant based', 'basado en plantas'],
  },
  vegetarian: {
    label: 'Vegetariano',
    aliases: ['vegetariano', 'vegetariana', 'veggie', 'sin carne'],
  },
  spicy: {
    label: 'Picante',
    aliases: ['picante', 'spicy', 'picoso', 'muy picante'],
  },
  lactose_free: {
    label: 'Sin lactosa',
    aliases: ['sin lactosa', 'deslactosado', 'deslactosada', 'sin lácteos', 'sin lacteos'],
  },
};

const REVIEW_TAG_META: Readonly<Record<z.infer<typeof reviewTagSchema>, VocabularyMeta>> = {
  friendly_staff: {
    label: 'Buena atención',
    aliases: ['buena atención', 'buena atencion', 'atención amable', 'amables', 'cordiales'],
  },
  fast: {
    label: 'Rápido',
    aliases: ['rápido', 'rapido', 'ágil', 'agil', 'poca espera', 'express'],
  },
  generous_portions: {
    label: 'Porciones generosas',
    aliases: ['porciones generosas', 'abundante', 'abundantes', 'generoso', 'plato grande'],
  },
  good_value: {
    label: 'Buen precio-calidad',
    aliases: ['buen precio', 'precio calidad', 'económico', 'economico', 'accesible', 'barato'],
  },
  nice_ambience: {
    label: 'Lindo ambiente',
    aliases: ['lindo ambiente', 'buen ambiente', 'tranquilo', 'acogedor', 'agradable'],
  },
  family_friendly: {
    label: 'Para ir en familia',
    aliases: ['para familias', 'para ir con chicos', 'con niños', 'familiar', 'chicos'],
  },
  work_friendly: {
    label: 'Para trabajar',
    aliases: ['para trabajar', 'con la compu', 'laptop', 'estudiar', 'coworking'],
  },
};

const MERCHANT_SERVICE_META: Readonly<
  Record<z.infer<typeof merchantServiceSchema>, VocabularyMeta>
> = {
  takeaway: {
    label: 'Para llevar',
    aliases: ['para llevar', 'take away', 'takeaway', 'retiro en mostrador', 'retiro'],
  },
  delivery: {
    label: 'Delivery',
    aliases: ['delivery', 'envío', 'envio', 'a domicilio', 'reparto'],
  },
  wifi: {
    label: 'Wi-Fi',
    aliases: ['wifi', 'wi-fi', 'internet'],
  },
  outdoor_seating: {
    label: 'Mesas al aire libre',
    aliases: ['aire libre', 'vereda', 'patio', 'terraza', 'mesas afuera'],
  },
  accessible: {
    label: 'Accesible',
    aliases: ['accesible', 'rampa', 'silla de ruedas', 'accesibilidad'],
  },
  parking: {
    label: 'Estacionamiento',
    aliases: ['estacionamiento', 'cochera', 'parking', 'donde estacionar'],
  },
};

const MERCHANT_PAYMENT_METHOD_META: Readonly<
  Record<z.infer<typeof merchantPaymentMethodSchema>, VocabularyMeta>
> = {
  cash: {
    label: 'Efectivo',
    aliases: ['efectivo', 'plata', 'contado'],
  },
  debit: {
    label: 'Débito',
    aliases: ['débito', 'debito', 'tarjeta de débito', 'tarjeta de debito'],
  },
  credit: {
    label: 'Crédito',
    aliases: ['crédito', 'credito', 'tarjeta de crédito', 'tarjeta de credito', 'tarjeta'],
  },
  transfer: {
    label: 'Transferencia',
    aliases: ['transferencia', 'mercado pago', 'mercadopago', 'qr', 'alias', 'billetera'],
  },
};

const OCCASION_META: Readonly<Record<z.infer<typeof occasionSchema>, VocabularyMeta>> = {
  solo: { label: 'Solo', aliases: ['solo', 'sola', 'ir solo'] },
  couple: { label: 'En pareja', aliases: ['en pareja', 'pareja', 'cita', 'romántico', 'novios'] },
  family: { label: 'En familia', aliases: ['familia', 'en familia', 'con chicos', 'hijos'] },
  friends: { label: 'Con amigos', aliases: ['amigos', 'con amigos', 'grupo', 'juntada'] },
  work: { label: 'De trabajo', aliases: ['trabajo', 'reunión', 'reunion', 'oficina', 'laburo'] },
};

const MEAL_TIME_META: Readonly<Record<z.infer<typeof mealTimeSchema>, VocabularyMeta>> = {
  breakfast: { label: 'Desayuno', aliases: ['desayuno', 'desayunar', 'mañana'] },
  lunch: { label: 'Almuerzo', aliases: ['almuerzo', 'almorzar', 'mediodía', 'mediodia'] },
  afternoon_snack: {
    label: 'Merienda',
    aliases: ['merienda', 'merendar', 'tarde', 'media tarde'],
  },
  dinner: { label: 'Cena', aliases: ['cena', 'cenar', 'noche'] },
  late_night: {
    label: 'Trasnoche',
    aliases: ['trasnoche', 'madrugada', 'tarde a la noche', 'después de medianoche'],
  },
};

const SERVICE_MODE_META: Readonly<Record<z.infer<typeof serviceModeSchema>, VocabularyMeta>> = {
  dine_in: { label: 'En el comercio', aliases: ['en el lugar', 'comer ahí', 'salón', 'salon'] },
  takeaway: { label: 'Para llevar', aliases: ['para llevar', 'retiro', 'takeaway'] },
  delivery: { label: 'Delivery', aliases: ['delivery', 'a domicilio', 'envío'] },
};

const WAIT_TIME_META: Readonly<Record<z.infer<typeof waitTimeSchema>, VocabularyMeta>> = {
  under_10: { label: 'Menos de 10 min', aliases: ['sin espera', 'al instante', 'menos de 10'] },
  from_10_to_20: { label: 'Entre 10 y 20 min', aliases: ['rápido', '10 a 20 minutos'] },
  from_20_to_40: { label: 'Entre 20 y 40 min', aliases: ['espera media', '20 a 40 minutos'] },
  over_40: { label: 'Más de 40 min', aliases: ['mucha espera', 'lento', 'más de 40 minutos'] },
};

/** Vocabulario estático canónico en español derivado de los enums cerrados de Cartio. */
export const STATIC_AGENT_VOCABULARY = {
  merchantTypes: entriesFromEnum(merchantTypeSchema.options, MERCHANT_TYPE_META),
  menuItemTags: entriesFromEnum(menuItemTagSchema.options, MENU_ITEM_TAG_META),
  reviewTags: entriesFromEnum(reviewTagSchema.options, REVIEW_TAG_META),
  services: entriesFromEnum(merchantServiceSchema.options, MERCHANT_SERVICE_META),
  paymentMethods: entriesFromEnum(
    merchantPaymentMethodSchema.options,
    MERCHANT_PAYMENT_METHOD_META,
  ),
  occasions: entriesFromEnum(occasionSchema.options, OCCASION_META),
  mealTimes: entriesFromEnum(mealTimeSchema.options, MEAL_TIME_META),
  serviceModes: entriesFromEnum(serviceModeSchema.options, SERVICE_MODE_META),
  waitTimes: entriesFromEnum(waitTimeSchema.options, WAIT_TIME_META),
} as const;

export function utf8ByteLength(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? 0;
    if (codePoint <= 0x7f) bytes += 1;
    else if (codePoint <= 0x7ff) bytes += 2;
    else if (codePoint <= 0xffff) bytes += 3;
    else bytes += 4;
  }
  return bytes;
}

/** Conserva el prefijo más largo de `items` cuya serialización JSON no supera `maxBytes`. */
export function fitItemsWithinByteBudget<T>(
  items: readonly T[],
  maxBytes: number = AGENT_CATALOG_MAX_RESULT_BYTES,
): { items: T[]; truncated: boolean; bytes: number } {
  if (!Number.isFinite(maxBytes)) {
    throw new RangeError('maxBytes tiene que ser un número finito');
  }
  if (maxBytes < 2) {
    return { items: [], truncated: items.length > 0, bytes: 0 };
  }

  const accepted: T[] = [];
  let currentBytes = 2; // `[]`

  for (const item of items) {
    const itemBytes = utf8ByteLength(JSON.stringify(item));
    const nextBytes = currentBytes + (accepted.length > 0 ? 1 : 0) + itemBytes;
    if (nextBytes > maxBytes) {
      return { items: accepted, truncated: true, bytes: currentBytes };
    }
    accepted.push(item);
    currentBytes = nextBytes;
  }

  return { items: accepted, truncated: false, bytes: currentBytes };
}

/** Normaliza espacios y recorta texto anonimizado respetando caracteres Unicode. */
export function truncateRedactedComment(
  text: string,
  maxChars: number = AGENT_CATALOG_MAX_COMMENT_CHARS,
): string {
  if (!Number.isInteger(maxChars) || maxChars <= 0) return '';
  const normalized = text.trim().replace(/\s+/g, ' ');
  if (normalized === '') return '';
  const codePoints = [...normalized];
  if (codePoints.length <= maxChars) return normalized;
  if (maxChars === 1) return '…';
  return `${codePoints
    .slice(0, maxChars - 1)
    .join('')
    .trimEnd()}…`;
}
