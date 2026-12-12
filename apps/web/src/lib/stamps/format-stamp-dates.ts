import type { StampCardsResponse } from '@cartio/shared';

export type StampCardItem = StampCardsResponse['items'][number];

const BUSINESS_TIME_ZONE = 'America/Argentina/Buenos_Aires';

// RN-40: fechas y horas visibles al cliente en hora de Argentina.
const expirationDateFormatter = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'medium',
  timeZone: BUSINESS_TIME_ZONE,
});

const visitDateFormatter = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: BUSINESS_TIME_ZONE,
});

const visitTimeFormatter = new Intl.DateTimeFormat('es-AR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: BUSINESS_TIME_ZONE,
});

/** Formatea el vencimiento de un sello en zona horaria de Argentina (RN-06, RN-40). */
export function formatStampExpirationDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : expirationDateFormatter.format(date);
}

/** Formatea la fecha y hora de una visita en zona horaria de Argentina (RN-40). */
export function formatVisitDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${visitDateFormatter.format(date)} · ${visitTimeFormatter.format(date)}`;
}

/** True si el comercio está activo y tiene al menos una recompensa alcanzable con el saldo actual. */
export function hasReadyReward(card: StampCardItem): boolean {
  // RN-24: un comercio desactivado no habilita canje aunque el saldo alcance.
  if (!card.merchant.active) return false;
  return card.rewards.some((reward) => reward.stampsNeeded === 0);
}

function cardPriority(card: StampCardItem): number {
  if (!card.merchant.active) return 3;
  if (hasReadyReward(card)) return 0;
  if (card.balance > 0) return 1;
  return 2;
}

/**
 * Ordena los cartones para la vista de "Mis sellos" (docs/screens.md › HU-08):
 * primero activos con recompensa lista, luego en progreso, luego saldo 0 y al final desactivados.
 */
export function sortStampCards(items: readonly StampCardItem[]): StampCardItem[] {
  return items.toSorted((left, right) => cardPriority(left) - cardPriority(right));
}
