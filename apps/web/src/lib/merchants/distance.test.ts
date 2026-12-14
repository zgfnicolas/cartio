import { describe, expect, it } from 'vitest';

import { formatDistance, formatDistanceAriaLabel } from './distance';

describe('formateo de distancia', () => {
  it('formatea metros y kilómetros según el rango y redondea bordes a km', () => {
    expect(formatDistance(-5)).toBe('0 m');
    expect(formatDistance(0)).toBe('0 m');
    expect(formatDistance(1)).toBe('1 m');
    expect(formatDistance(350)).toBe('350 m');
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(999.6)).toBe('1 km');
    expect(formatDistance(1000)).toBe('1 km');
    expect(formatDistance(1240)).toBe('1,2 km');
    expect(formatDistance(1960)).toBe('2 km');
    expect(formatDistance(2000)).toBe('2 km');
    expect(formatDistance(12_340)).toBe('12,3 km');
  });

  it('genera etiquetas accesibles en singular y plural en español rioplatense', () => {
    expect(formatDistanceAriaLabel(-5)).toBe('A 0 metros');
    expect(formatDistanceAriaLabel(0)).toBe('A 0 metros');
    expect(formatDistanceAriaLabel(1)).toBe('A 1 metro');
    expect(formatDistanceAriaLabel(350)).toBe('A 350 metros');
    expect(formatDistanceAriaLabel(999)).toBe('A 999 metros');
    expect(formatDistanceAriaLabel(999.6)).toBe('A 1 kilómetro');
    expect(formatDistanceAriaLabel(1000)).toBe('A 1 kilómetro');
    expect(formatDistanceAriaLabel(1240)).toBe('A 1,2 kilómetros');
    expect(formatDistanceAriaLabel(1960)).toBe('A 2 kilómetros');
    expect(formatDistanceAriaLabel(2000)).toBe('A 2 kilómetros');
    expect(formatDistanceAriaLabel(12_340)).toBe('A 12,3 kilómetros');
  });
});
