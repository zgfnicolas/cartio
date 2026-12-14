import { describe, expect, it } from 'vitest';
import {
  customerFirstName,
  formatRedemptionCode,
  isRedemptionExpired,
  REDEMPTION_TTL_MINUTES,
  redemptionExpiresAt,
  selectExpiringStampIds,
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

  it('extrae solo el nombre de pila del cliente con respaldo seguro', () => {
    expect(customerFirstName('  Ana   María Pérez ')).toBe('Ana');
    expect(customerFirstName('Bruno')).toBe('Bruno');
    expect(customerFirstName('   ')).toBe('Cliente');
  });

  it('rn06, rn09 y rn25 eligen los N sellos vigentes que vencen antes desempatando por creación e id', () => {
    const at = new Date('2026-12-12T15:00:00.000Z');
    const stamps = [
      {
        id: 'stamp-late',
        createdAt: new Date('2026-10-01T10:00:00.000Z'),
        expiresAt: new Date('2027-06-01T10:00:00.000Z'),
        redemptionId: null,
        voidedAt: null,
      },
      {
        id: 'stamp-expired-exact',
        createdAt: new Date('2026-06-01T10:00:00.000Z'),
        expiresAt: at,
        redemptionId: null,
        voidedAt: null,
      },
      {
        id: 'stamp-voided',
        createdAt: new Date('2026-10-01T10:00:00.000Z'),
        expiresAt: new Date('2026-12-20T10:00:00.000Z'),
        redemptionId: null,
        voidedAt: new Date('2026-10-01T12:00:00.000Z'),
      },
      {
        id: 'stamp-used',
        createdAt: new Date('2026-10-02T10:00:00.000Z'),
        expiresAt: new Date('2026-12-21T10:00:00.000Z'),
        redemptionId: 'redemption-1',
        voidedAt: null,
      },
      {
        id: 'stamp-tie-z-older',
        createdAt: new Date('2026-10-15T10:00:00.000Z'),
        expiresAt: new Date('2027-01-10T10:00:00.000Z'),
        redemptionId: null,
        voidedAt: null,
      },
      {
        id: 'stamp-tie-b-newer',
        createdAt: new Date('2026-11-01T10:00:00.000Z'),
        expiresAt: new Date('2027-01-10T10:00:00.000Z'),
        redemptionId: null,
        voidedAt: null,
      },
      {
        id: 'stamp-tie-a-newer',
        createdAt: new Date('2026-11-01T10:00:00.000Z'),
        expiresAt: new Date('2027-01-10T10:00:00.000Z'),
        redemptionId: null,
        voidedAt: null,
      },
      {
        id: 'stamp-earliest',
        createdAt: new Date('2026-11-15T10:00:00.000Z'),
        expiresAt: new Date('2026-12-12T15:00:00.001Z'),
        redemptionId: null,
        voidedAt: null,
      },
    ];

    // Desempate: expiresAt ASC → createdAt ASC (z-older antes que a/b-newer) → id ASC (a antes que b).
    expect(selectExpiringStampIds(stamps, 4, at)).toEqual([
      'stamp-earliest',
      'stamp-tie-z-older',
      'stamp-tie-a-newer',
      'stamp-tie-b-newer',
    ]);
    expect(selectExpiringStampIds(stamps, 10, at)).toHaveLength(5);
    expect(selectExpiringStampIds(stamps, 0, at)).toEqual([]);
  });
});
