import { describe, expect, it } from 'vitest';

import { MerchantsPrefetch } from '@/components/merchants/merchants-prefetch';

import { findElement } from '../../test/find-element';
import MerchantsPage from './page';

describe('/comercios: cableado de la precarga (#446)', () => {
  it('le pasa los searchParams de la página a la precarga', () => {
    const searchParams = Promise.resolve({ openNow: 'true' });

    const element = findElement(MerchantsPage({ searchParams }), MerchantsPrefetch);

    expect(element?.props.searchParams).toBe(searchParams);
  });
});
