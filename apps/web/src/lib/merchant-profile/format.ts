import type { MerchantProfileResponse, OpeningHours } from '@cartio/shared';

export {
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_ICONS,
  MERCHANT_TYPE_LABELS,
  formatPriceRange,
  formatPriceRangeLabel,
  formatPriceRangeText,
  PRICE_RANGE_REFERENCES,
  type MenuItemTag,
  type MerchantPriceRange,
  type MerchantType,
} from '../merchant-labels';

export type MerchantService = MerchantProfileResponse['services'][number];
export type MerchantPaymentMethod = MerchantProfileResponse['paymentMethods'][number];

export const MERCHANT_SERVICE_LABELS = {
  takeaway: 'Para llevar',
  delivery: 'Delivery',
  wifi: 'Wi-Fi',
  outdoor_seating: 'Mesas afuera',
  accessible: 'Accesible',
  parking: 'Estacionamiento',
} as const satisfies Record<MerchantService, string>;

export const MERCHANT_PAYMENT_METHOD_LABELS = {
  cash: 'Efectivo',
  debit: 'Débito',
  credit: 'Crédito',
  transfer: 'Transferencia o QR',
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

export type DayOpeningHours = {
  dayOfWeek: number;
  label: string;
  ranges: string[];
};

/** Agrupa las franjas por día (0 = Domingo .. 6 = Sábado) según RN-41. */
export function groupOpeningHours(openingHours: readonly OpeningHours[]): DayOpeningHours[] {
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

// RN-40: el día se cuenta con la hora de Argentina, no con la del navegador.
const argentinaWeekdayFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Argentina/Buenos_Aires',
  weekday: 'short',
});
const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

/** Día de la semana en Argentina (0 = Domingo .. 6 = Sábado). */
export function argentinaDayOfWeek(now: Date): number {
  return WEEKDAY_INDEX[argentinaWeekdayFormatter.format(now)] ?? now.getDay();
}

/**
 * Horario de hoy para la línea de la ficha (RN-41): "hoy de 08:00 a 20:00", "hoy de 08:00 a 12:00
 * y de 16:00 a 20:00", "hoy las 24 hs" o "hoy no abre".
 */
export function formatTodayHours(openingHours: readonly OpeningHours[], now: Date): string {
  const today = groupOpeningHours(openingHours)[argentinaDayOfWeek(now)];
  const ranges = today?.ranges ?? [];
  if (ranges.length === 0) return 'hoy no abre';
  if (ranges.includes('24 hs')) return 'hoy las 24 hs';
  return `hoy ${ranges.map((range) => `de ${range}`).join(' y ')}`;
}

/** Enlace de Google Maps con el recorrido hasta el comercio (HU-05). */
export function buildDirectionsHref(location: { latitude: number; longitude: number }): string {
  const destination = `${location.latitude},${location.longitude}`;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}
