import { menuItemTagSchema, merchantCardSchema } from '@cartio/shared';
import {
  Coffee,
  Croissant,
  Hamburger,
  IceCreamCone,
  UtensilsCrossed,
  type LucideIcon,
} from 'lucide-react';
import type { z } from 'zod';

export const merchantTypeSchema = merchantCardSchema.shape.typeSlug;
export const merchantPriceRangeSchema = merchantCardSchema.shape.priceRange;

export type MerchantType = z.infer<typeof merchantTypeSchema>;
export type MenuItemTag = z.infer<typeof menuItemTagSchema>;
export type MerchantPriceRange = z.infer<typeof merchantPriceRangeSchema>;
export type MerchantTypeOption = { slug: MerchantType; name: string };

export const MERCHANT_TYPES = merchantTypeSchema.options;
export const MENU_ITEM_TAGS = menuItemTagSchema.options;
export const MERCHANT_PRICE_RANGES: readonly MerchantPriceRange[] = [1, 2, 3, 4];

export const MERCHANT_TYPE_LABELS = {
  restaurant: 'Restaurante',
  cafe: 'Cafetería',
  ice_cream_shop: 'Heladería',
  fast_food: 'Comida rápida',
  bakery: 'Panadería',
} as const satisfies Record<MerchantType, string>;

export const DEFAULT_MERCHANT_CATEGORIES: readonly MerchantTypeOption[] = MERCHANT_TYPES.map(
  (slug) => ({ slug, name: MERCHANT_TYPE_LABELS[slug] }),
);

// Íconos de los tipos (docs/design.md › Badges y chips): un tipo nuevo sin ícono no compila.
export const MERCHANT_TYPE_ICONS = {
  restaurant: UtensilsCrossed,
  cafe: Coffee,
  ice_cream_shop: IceCreamCone,
  fast_food: Hamburger,
  bakery: Croissant,
} as const satisfies Record<MerchantType, LucideIcon>;

export const MENU_ITEM_TAG_LABELS = {
  gluten_free: 'Sin TACC',
  vegan: 'Vegano',
  vegetarian: 'Vegetariano',
  spicy: 'Picante',
  lactose_free: 'Sin lactosa',
} as const satisfies Record<MenuItemTag, string>;

// Referencias del gasto por persona de cada rango (docs/data_model.md › Rango de precio, que
// sigue siendo la fuente). En minúscula porque siempre van en medio de una oración.
// MerchantPriceRange es `number` (1 a 4 por Zod en el borde): la cobertura de los cuatro
// valores la prueba merchant-labels.test.ts contra MERCHANT_PRICE_RANGES.
export const PRICE_RANGE_REFERENCES: Record<MerchantPriceRange, string> = {
  1: 'hasta $8.000',
  2: 'hasta $15.000',
  3: 'hasta $25.000',
  4: 'más de $25.000',
};

export function formatPriceRange(priceRange: MerchantPriceRange): string {
  return '$'.repeat(priceRange);
}

function formatPriceRangePerPerson(priceRange: MerchantPriceRange): string {
  return `${PRICE_RANGE_REFERENCES[priceRange]} por persona`;
}

/** Referencia corta sin signos repetidos: "Hasta $15.000", "Más de $25.000". */
export function formatPriceRangeShort(priceRange: MerchantPriceRange): string {
  const text = PRICE_RANGE_REFERENCES[priceRange] ?? '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** El texto visible en la tarjeta, el mapa y la ficha: "Hasta $15.000 por persona". Sin los signos. */
export function formatPriceRangeText(priceRange: MerchantPriceRange): string {
  const text = formatPriceRangePerPerson(priceRange);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function formatPriceRangeLabel(priceRange: MerchantPriceRange): string {
  return `Rango de precio: ${formatPriceRangePerPerson(priceRange)}`;
}
