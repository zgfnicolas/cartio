import { describe, expect, it } from 'vitest';

import {
  argentinaDayOfWeek,
  buildDirectionsHref,
  buildPhoneHref,
  buildWhatsappHref,
  formatPriceArs,
  formatPriceRange,
  formatPriceRangeLabel,
  formatScore,
  formatTodayHours,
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
    expect(formatPriceRangeLabel(3)).toBe('Rango de precio: hasta $25.000 por persona');
    expect(formatScore(4.5)).toBe('4,5');
  });

  it('rn41 agrupa horarios por día, ordena franjas, incluye noches que cruzan medianoche y 24 hs', () => {
    const openingHoursByDay = groupOpeningHours([
      { dayOfWeek: 1, opensAt: '19:00', closesAt: '23:30' },
      { dayOfWeek: 1, opensAt: '11:00', closesAt: '15:00' },
      { dayOfWeek: 5, opensAt: '20:00', closesAt: '02:00' },
      { dayOfWeek: 6, opensAt: '00:00', closesAt: '00:00' },
    ]);

    expect(openingHoursByDay).toHaveLength(7);
    expect(openingHoursByDay[0]).toEqual({ dayOfWeek: 0, label: 'Domingo', ranges: [] });
    expect(openingHoursByDay[1]).toEqual({
      dayOfWeek: 1,
      label: 'Lunes',
      ranges: ['11:00 a 15:00', '19:00 a 23:30'],
    });
    expect(openingHoursByDay[5]).toEqual({
      dayOfWeek: 5,
      label: 'Viernes',
      ranges: ['20:00 a 02:00'],
    });
    expect(openingHoursByDay[6]).toEqual({
      dayOfWeek: 6,
      label: 'Sábado',
      ranges: ['24 hs'],
    });

    const empty = groupOpeningHours([]);
    expect(empty).toHaveLength(7);
    expect(empty.every((day) => day.ranges.length === 0)).toBe(true);
  });

  it('arma enlaces seguros de WhatsApp y teléfono', () => {
    expect(buildWhatsappHref('+54 9 11 1234-5678')).toBe('https://wa.me/5491112345678');
    expect(buildWhatsappHref('sin numeros')).toBeNull();
    expect(buildPhoneHref('+54 11 4321-0000')).toBe('tel:+541143210000');
    expect(buildPhoneHref('---')).toBeNull();
  });
});

describe('formatTodayHours', () => {
  const hours = [
    { dayOfWeek: 1, opensAt: '08:00', closesAt: '12:00' },
    { dayOfWeek: 1, opensAt: '16:00', closesAt: '20:00' },
    { dayOfWeek: 6, opensAt: '00:00', closesAt: '00:00' },
  ];

  it('rn41 junta las franjas de hoy', () => {
    // Lunes 14/12/2026 a las 10:00 de Argentina.
    expect(formatTodayHours(hours, new Date('2026-12-14T13:00:00Z'))).toBe(
      'hoy de 08:00 a 12:00 y de 16:00 a 20:00',
    );
  });

  it('rn41 dice "las 24 hs" y "no abre"', () => {
    expect(formatTodayHours(hours, new Date('2026-12-19T15:00:00Z'))).toBe('hoy las 24 hs');
    expect(formatTodayHours(hours, new Date('2026-12-15T15:00:00Z'))).toBe('hoy no abre');
  });

  it('rn40 usa el día de Argentina aunque en UTC ya sea el siguiente', () => {
    // Lunes 23:30 en Argentina = martes 02:30 UTC.
    expect(argentinaDayOfWeek(new Date('2026-12-15T02:30:00Z'))).toBe(1);
    expect(formatTodayHours(hours, new Date('2026-12-15T02:30:00Z'))).toBe(
      'hoy de 08:00 a 12:00 y de 16:00 a 20:00',
    );
  });
});

describe('buildDirectionsHref', () => {
  it('arma el recorrido de Google Maps hasta la ubicación', () => {
    expect(buildDirectionsHref({ latitude: -34.6037, longitude: -58.3816 })).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-34.6037%2C-58.3816',
    );
  });
});
