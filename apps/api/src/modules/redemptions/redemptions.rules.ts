// RN-07: el código de canje de 6 dígitos vence a los 15 minutos de pedido.
export const REDEMPTION_TTL_MINUTES = 15;
export const REDEMPTION_TTL_MS = REDEMPTION_TTL_MINUTES * 60_000;

export function redemptionExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + REDEMPTION_TTL_MS);
}

export function isRedemptionExpired(expiresAt: Date, at: Date): boolean {
  return expiresAt.getTime() <= at.getTime();
}

export function formatRedemptionCode(value: number): string {
  return String(value).padStart(6, '0');
}

// HU-14: en Modo caja se muestra solo el nombre de pila del cliente.
export function customerFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/, 1)[0];
  return first && first.length > 0 ? first : 'Cliente';
}

export type SelectableStamp = {
  id: string;
  createdAt: Date;
  expiresAt: Date;
  redemptionId: string | null;
  voidedAt: Date | null;
};

// RN-06, RN-09, RN-25: regla pura de referencia (Spec 5) que elige los N sellos vigentes que
// vencen antes (desempate por createdAt ASC e id ASC ASCII, igual que `lockExpiringStamps`).
export function selectExpiringStampIds(
  stamps: readonly SelectableStamp[],
  count: number,
  at: Date,
): string[] {
  if (count <= 0) return [];
  return stamps
    .filter(
      (stamp) =>
        stamp.redemptionId === null &&
        stamp.voidedAt === null &&
        stamp.expiresAt.getTime() > at.getTime(),
    )
    .sort(
      (a, b) =>
        a.expiresAt.getTime() - b.expiresAt.getTime() ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    )
    .slice(0, count)
    .map((stamp) => stamp.id);
}
