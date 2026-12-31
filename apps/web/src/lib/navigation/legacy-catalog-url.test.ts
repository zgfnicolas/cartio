import { describe, expect, it } from 'vitest';

import { legacyCatalogUrl } from './legacy-catalog-url';

const redirectFor = (query: string) => legacyCatalogUrl(new URLSearchParams(query));

describe('URL viejas de la portada (#446)', () => {
  it.each([
    ['view=map', '/comercios?view=map'],
    ['mode=platos', '/platos'],
    ['mode=platos&openNow=true', '/platos?openNow=true'],
    ['mode=platos&view=map', '/platos'],
    ['q=fogon&type=cafe', '/comercios?q=fogon&type=cafe'],
    ['minScore=4&priceRange=2,1', '/comercios?minScore=4&priceRange=1%2C2'],
  ])('redirige /?%s a %s', (query, expected) => {
    expect(redirectFor(query)).toBe(expected);
  });

  it.each(['', 'utm_source=volante', 'type=inventado', 'view=list'])(
    'se queda en la portada con "%s"',
    (query) => {
      expect(redirectFor(query)).toBeNull();
    },
  );
});
