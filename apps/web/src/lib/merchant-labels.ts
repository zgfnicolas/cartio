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

export function formatPriceRange(priceRange: MerchantPriceRange): string {
  return '$'.repeat(priceRange);
}

export function formatPriceRangeLabel(priceRange: MerchantPriceRange): string {
  return `Rango de precio: ${priceRange} de 4`;
}
