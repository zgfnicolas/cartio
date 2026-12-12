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
