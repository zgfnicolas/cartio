import { describe, expect, it } from 'vitest';

import {
  buildPhoneHref,
  buildWhatsappHref,
  formatPriceArs,
  formatPriceRange,
  formatPriceRangeLabel,
  formatScore,
  groupOpeningHours,
} from './format';

describe('formateadores de la ficha del comercio', () => {
  it('formatea precios en pesos argentinos desde centavos', () => {
    expect(formatPriceArs(0)).toBe('$ 0');
    expect(formatPriceArs(450000)).toBe('$ 4.500');
    expect(formatPriceArs(450050)).toBe('$ 4.500,50');
  });

  it('formatea rango de precio y puntuación', () => {
    expect(formatPriceRange(3)).toBe('$$$');
    expect(formatPriceRangeLabel(3)).toBe('Rango de precio: 3 de 4');
    expect(formatScore(4.5)).toBe('4,5');
  });

  it('rn41 agrupa horarios por día, ordena franjas y marca 24 hs', () => {
    const schedule = groupOpeningHours([
      { dayOfWeek: 1, opensAt: '19:00', closesAt: '23:30' },
      { dayOfWeek: 1, opensAt: '11:00', closesAt: '15:00' },
      { dayOfWeek: 6, opensAt: '00:00', closesAt: '00:00' },
    ]);

    expect(schedule).toHaveLength(7);
    expect(schedule[0]).toEqual({ dayOfWeek: 0, label: 'Domingo', ranges: [] });
    expect(schedule[1]).toEqual({
      dayOfWeek: 1,
      label: 'Lunes',
      ranges: ['11:00 a 15:00', '19:00 a 23:30'],
    });
    expect(schedule[6]).toEqual({
      dayOfWeek: 6,
      label: 'Sábado',
      ranges: ['24 hs'],
    });
  });

  it('arma enlaces seguros de WhatsApp y teléfono', () => {
    expect(buildWhatsappHref('+54 9 11 1234-5678')).toBe('https://wa.me/5491112345678');
    expect(buildWhatsappHref('sin numeros')).toBeNull();
    expect(buildPhoneHref('+54 11 4321-0000')).toBe('tel:+541143210000');
    expect(buildPhoneHref('---')).toBeNull();
  });
});
