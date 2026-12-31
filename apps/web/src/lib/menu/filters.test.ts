import { describe, expect, it } from 'vitest';

import {
  parseMenuItemFilters,
  serializeMenuItemFilters,
  toMenuItemCatalogApiQuery,
} from './filters';

const parse = (query: string) => parseMenuItemFilters(new URLSearchParams(query));

describe('filtros de platos en la URL', () => {
  it('conserva los filtros en un ciclo de serializar y parsear', () => {
    const filters = {
      q: 'milanesa',
      merchantType: 'restaurant' as const,
      tag: 'vegan' as const,
      maxPriceCents: 0,
      openNow: true,
      sort: 'price_asc' as const,
    };

    expect(parseMenuItemFilters(serializeMenuItemFilters(filters))).toEqual(filters);
  });

  it('descarta solo los valores inválidos', () => {
    expect(
      parse('q=pizza&merchantType=inventado&tag=x&maxPriceCents=-1&openNow=false&sort=azar'),
    ).toEqual({ q: 'pizza', sort: 'score' });
    expect(parse('q=%20%20&maxPriceCents=')).toEqual({ sort: 'score' });
  });

  it('pide a la API el tamaño de página y el cursor', () => {
    expect(toMenuItemCatalogApiQuery({ sort: 'score' })).toBe('?limit=9');
    expect(toMenuItemCatalogApiQuery({ openNow: true }, 'abc')).toBe(
      '?openNow=true&limit=9&cursor=abc',
    );
  });
});
