import type { MerchantProfileResponse, OpeningHours, menuItemTagSchema } from '@cartio/shared';
import type { z } from 'zod';

export type MerchantType = MerchantProfileResponse['typeSlug'];
export type MenuItemTag = z.infer<typeof menuItemTagSchema>;
export type MerchantService = MerchantProfileResponse['services'][number];
export type MerchantPaymentMethod = MerchantProfileResponse['paymentMethods'][number];
export type MerchantPriceRange = MerchantProfileResponse['priceRange'];

export const MERCHANT_TYPE_LABELS = {
  restaurant: 'Restaurante',
  cafe: 'Cafetería',
  ice_cream_shop: 'Heladería',
  fast_food: 'Comida rápida',
  bakery: 'Panadería',
} as const satisfies Record<MerchantType, string>;

export const MENU_ITEM_TAG_LABELS = {
  gluten_free: 'Sin TACC',
  vegan: 'Vegano',
  vegetarian: 'Vegetariano',
  spicy: 'Picante',
  lactose_free: 'Sin lactosa',
} as const satisfies Record<MenuItemTag, string>;

export const MERCHANT_SERVICE_LABELS = {
  takeaway: 'Para llevar',
  delivery: 'Delivery',
  wifi: 'Wi-Fi',
  outdoor_seating: 'Mesas al aire libre',
  accessible: 'Accesible',
  parking: 'Estacionamiento',
} as const satisfies Record<MerchantService, string>;

export const MERCHANT_PAYMENT_METHOD_LABELS = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia',
} as const satisfies Record<MerchantPaymentMethod, string>;

export const DAY_OF_WEEK_LABELS = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
] as const;

export function formatPriceRange(priceRange: MerchantPriceRange): string {
  return '$'.repeat(priceRange);
}

export function formatPriceRangeLabel(priceRange: MerchantPriceRange): string {
  return `Rango de precio: ${priceRange} de 4`;
}

/** Formatea centavos en pesos argentinos (`$ 4.500` o `$ 4.500,50`). */
export function formatPriceArs(priceCents: number): string {
  const hasCents = priceCents % 100 !== 0;
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: hasCents ? 2 : 0,
    maximumFractionDigits: hasCents ? 2 : 0,
  }).format(priceCents / 100);
  return `$ ${formatted}`;
}

/** Formatea una Puntuación con coma decimal (`4,5`). */
export function formatScore(score: number): string {
  return score.toFixed(1).replace('.', ',');
}

export type DaySchedule = {
  dayOfWeek: number;
  label: string;
  ranges: string[];
};

/** Agrupa las franjas por día (0 = Domingo .. 6 = Sábado) según RN-41. */
export function groupOpeningHours(openingHours: readonly OpeningHours[]): DaySchedule[] {
  const byDay = new Map<number, OpeningHours[]>();
  for (const slot of openingHours) {
    const list = byDay.get(slot.dayOfWeek) ?? [];
    list.push(slot);
    byDay.set(slot.dayOfWeek, list);
  }

  return DAY_OF_WEEK_LABELS.map((label, dayOfWeek) => {
    const slots = (byDay.get(dayOfWeek) ?? []).toSorted((a, b) =>
      a.opensAt.localeCompare(b.opensAt),
    );
    const ranges = slots.map(({ opensAt, closesAt }) =>
      opensAt === '00:00' && closesAt === '00:00' ? '24 hs' : `${opensAt} a ${closesAt}`,
    );
    return { dayOfWeek, label, ranges };
  });
}

/** Arma un enlace `https://wa.me/<dígitos>` seguro o devuelve `null` si no hay dígitos. */
export function buildWhatsappHref(whatsapp: string): string | null {
  const digits = whatsapp.replaceAll(/\D/g, '');
  return digits.length > 0 ? `https://wa.me/${digits}` : null;
}

/** Arma un enlace `tel:` conservando solo `+` inicial y dígitos. */
export function buildPhoneHref(phone: string): string | null {
  const cleaned = phone.trim().replaceAll(/(?!^\+)[^\d]/g, '');
  return /\d/.test(cleaned) ? `tel:${cleaned}` : null;
}
