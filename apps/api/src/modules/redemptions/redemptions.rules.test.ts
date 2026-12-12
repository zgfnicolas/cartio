import { describe, expect, it } from 'vitest';
import {
  formatRedemptionCode,
  isRedemptionExpired,
  REDEMPTION_TTL_MINUTES,
  redemptionExpiresAt,
} from './redemptions.rules.ts';

describe('reglas puras de canjes', () => {
  it('rn07 calcula el vencimiento exactamente a los 15 minutos', () => {
    expect(REDEMPTION_TTL_MINUTES).toBe(15);
    const createdAt = new Date('2026-12-12T15:00:00.000Z');
    const expiresAt = redemptionExpiresAt(createdAt);
    expect(expiresAt.toISOString()).toBe('2026-12-12T15:15:00.000Z');
    expect(isRedemptionExpired(expiresAt, new Date('2026-12-12T15:14:59.999Z'))).toBe(false);
    expect(isRedemptionExpired(expiresAt, new Date('2026-12-12T15:15:00.000Z'))).toBe(true);
    expect(isRedemptionExpired(expiresAt, new Date('2026-12-12T15:15:00.001Z'))).toBe(true);
  });

  it('rn07 formatea códigos numéricos de 6 dígitos con ceros a la izquierda', () => {
    expect(formatRedemptionCode(0)).toBe('000000');
    expect(formatRedemptionCode(42)).toBe('000042');
    expect(formatRedemptionCode(999_999)).toBe('999999');
  });
});
