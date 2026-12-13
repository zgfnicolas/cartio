import { describe, expect, it } from 'vitest';

import {
  computeRemainingSeconds,
  createRedemptionIdempotencyKey,
  formatDeliveredDate,
  formatRedemptionCode,
  formatRemainingTime,
  isTransientRedemptionError,
  redemptionCodeAriaLabel,
} from './format-redemption';

describe('format-redemption', () => {
  it('agrupa el código de 6 dígitos en dos bloques de 3, arma lectura dígito por dígito y tolera largos distintos', () => {
    expect(formatRedemptionCode('482913')).toBe('482 913');
    expect(formatRedemptionCode(' 000123 ')).toBe('000 123');
    expect(formatRedemptionCode('1234')).toBe('1234');
    expect(redemptionCodeAriaLabel('482913')).toBe('Código de canje: 4 8 2, 9 1 3');
    expect(redemptionCodeAriaLabel('1234')).toBe('Código de canje: 1234');
  });

  it('rn07 calcula los segundos restantes redondeando hacia arriba y los formatea como MM:SS sin bajar de cero', () => {
    const expiresAt = '2026-12-12T15:15:00.000Z';
    expect(computeRemainingSeconds(expiresAt, Date.parse('2026-12-12T15:00:28.000Z'))).toBe(872);
    // 500 ms restantes → 1 s (no dispara expiración prematura antes del instante exacto).
    expect(computeRemainingSeconds(expiresAt, Date.parse('2026-12-12T15:14:59.500Z'))).toBe(1);
    expect(formatRemainingTime(872)).toBe('14:32');
    expect(formatRemainingTime(5)).toBe('00:05');
    expect(formatRemainingTime(0)).toBe('00:00');
    expect(formatRemainingTime(-10)).toBe('00:00');
    expect(computeRemainingSeconds(expiresAt, Date.parse('2026-12-12T15:15:00.000Z'))).toBe(0);
    expect(computeRemainingSeconds(expiresAt, Date.parse('2026-12-12T15:20:00.000Z'))).toBe(0);
    expect(computeRemainingSeconds('fecha-invalida', Date.parse('2026-12-12T15:00:00.000Z'))).toBe(
      0,
    );
  });

  it('rn40 formatea la fecha de entrega en zona horaria de Argentina y conserva el texto si la fecha es inválida', () => {
    // 02:00 UTC del 4 dic equivale a las 23:00 del 3 dic en Argentina.
    const formatted = formatDeliveredDate('2026-12-04T02:00:00.000Z');
    expect(formatted).toContain('3');
    expect(formatted).toContain('dic');
    expect(formatted).not.toContain('4');
    expect(formatDeliveredDate('no-es-fecha')).toBe('no-es-fecha');
  });

  it('genera claves de idempotencia válidas y distingue fallos transitorios de errores definitivos', () => {
    const key = createRedemptionIdempotencyKey();
    expect(key.length).toBeGreaterThanOrEqual(8);
    expect(key.length).toBeLessThanOrEqual(100);
    expect(isTransientRedemptionError({ code: 'network_error', status: 0 })).toBe(true);
    expect(isTransientRedemptionError({ code: 'server_waking', status: 503 })).toBe(true);
    expect(isTransientRedemptionError({ code: 'internal_error', status: 500 })).toBe(true);
    expect(isTransientRedemptionError({ code: 'rate_limited', status: 429 })).toBe(false);
    expect(isTransientRedemptionError({ code: 'pending_redemption_exists', status: 409 })).toBe(
      false,
    );
  });
});
