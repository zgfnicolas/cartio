import { describe, expect, it } from 'vitest';

import {
  countActiveFilters,
  hasActiveFilters,
  parseMerchantFilters,
  serializeMerchantFilters,
  toMerchantListApiQuery,
} from './filters';

describe('filtros de comercios en la URL', () => {
  it('rn14 parsea todos los filtros válidos ordenando listas de forma canónica', () => {
    const params = new URLSearchParams(
      'q=%20parrilla%20&type=cafe&openNow=true&minScore=4.5&priceRange=3,1&tags=vegan,gluten_free',
    );

    expect(parseMerchantFilters(params)).toEqual({
      q: 'parrilla',
      type: 'cafe',
      openNow: true,
      minScore: 4.5,
      priceRange: [1, 3],
      tags: ['gluten_free', 'vegan'],
    });
  });

  it('rn14 descarta solo los parámetros inválidos y conserva los válidos', () => {
    const params = new URLSearchParams(
      `q=${encodeURIComponent('a'.repeat(81))}&type=inventado&openNow=true&minScore=4.3&priceRange=2,99,2&tags=vegan,inventado,vegan`,
    );

    expect(parseMerchantFilters(params)).toEqual({
      openNow: true,
      priceRange: [2],
      tags: ['vegan'],
    });
    expect(parseMerchantFilters(new URLSearchParams('q=%20%20%20'))).toEqual({});
  });

  it('ignora openNow cuando no es true y minScore fuera de rango', () => {
    const params = new URLSearchParams('openNow=false&minScore=6');

    expect(parseMerchantFilters(params)).toEqual({});
  });

  it('conserva los filtros en un ciclo de serializar y parsear', () => {
    const original = {
      q: 'Junín',
      type: 'restaurant' as const,
      openNow: true as const,
      minScore: 4,
      priceRange: [1, 2] as const,
      tags: ['gluten_free', 'spicy'] as const,
    };

    const serialized = serializeMerchantFilters(original);
    expect(parseMerchantFilters(serialized)).toEqual(original);
  });

  it('arma el query string para la API con y sin cursor', () => {
    expect(toMerchantListApiQuery({})).toBe('');
    expect(toMerchantListApiQuery({ q: 'Junín', type: 'bakery', openNow: true })).toBe(
      '?q=Jun%C3%ADn&type=bakery&openNow=true',
    );
    expect(toMerchantListApiQuery({ type: 'bakery' }, 'cursor-2')).toBe(
      '?type=bakery&cursor=cursor-2',
    );
  });

  it('cuenta un filtro por chip quitable y detecta si hay filtros activos (incluido q)', () => {
    expect(hasActiveFilters({})).toBe(false);
    expect(countActiveFilters({})).toBe(0);
    expect(countActiveFilters({ q: 'fogon' })).toBe(0);
    expect(hasActiveFilters({ q: 'fogon' })).toBe(true);
    expect(countActiveFilters({ type: 'cafe', openNow: true })).toBe(2);
    expect(hasActiveFilters({ type: 'cafe' })).toBe(true);
    expect(countActiveFilters({ minScore: 4, priceRange: [1, 2], tags: ['vegan'] })).toBe(4);
  });
});
