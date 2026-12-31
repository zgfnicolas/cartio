import { describe, expect, it } from 'vitest';

import { MenuItemsPrefetch } from '@/components/menu-catalog/menu-items-prefetch';

import { findElement } from '../../test/find-element';
import MenuItemsPage from './page';

describe('/platos: cableado de la precarga (#446)', () => {
  it('le pasa los searchParams de la página a la precarga', () => {
    const searchParams = Promise.resolve({ openNow: 'true' });

    const element = findElement(MenuItemsPage({ searchParams }), MenuItemsPrefetch);

    expect(element?.props.searchParams).toBe(searchParams);
  });
});
