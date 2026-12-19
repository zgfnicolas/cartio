import { describe, expect, it } from 'vitest';

import { MerchantsPrefetch } from '@/components/merchants/merchants-prefetch';

import { findElement } from '../test/find-element';
import HomePage from './page';

describe('inicio: cableado del prefetch (#302)', () => {
  it('le pasa los searchParams de la página a MerchantsPrefetch', () => {
    const searchParams = Promise.resolve({ type: 'cafe' });

    const element = findElement(HomePage({ searchParams }), MerchantsPrefetch);

    expect(element?.props.searchParams).toBe(searchParams);
  });
});
