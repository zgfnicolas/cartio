import {
  merchantCategoryLeadersResponseSchema,
  publicMenuItemCatalogResponseSchema,
} from '@cartio/shared';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../test/msw-server';
import { flushSession, renderWithSession } from '../test/session';
import HomePage from './page';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn() }),
}));

// `MerchantsPrefetch` es un Server Component async: jsdom no lo puede renderizar. Se prueba aparte
// (`merchants-prefetch.test.tsx`); acá se reemplaza por el cliente al que le pasa los datos.
vi.mock('@/components/merchants/merchants-prefetch', async () => {
  const { HomeLanding } = await import('@/components/merchants/home-landing');
  return { MerchantsPrefetch: () => <HomeLanding /> };
});

const searchParams = Promise.resolve({});

beforeEach(() => {
  server.use(
    http.get('*/api/v1/merchants/category-leaders', () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    ),
    http.get('*/api/v1/merchants', () => HttpResponse.json({ items: [], nextCursor: null })),
    http.get('*/api/v1/menu-items', () =>
      HttpResponse.json(publicMenuItemCatalogResponseSchema.parse({ items: [], nextCursor: null })),
    ),
  );
});

afterEach(() => {
  localStorage.clear();
});

describe('inicio', () => {
  it('renderiza el titular principal y el centro de exploración unificado', async () => {
    renderWithSession(<HomePage searchParams={searchParams} />);
    await screen.findByRole('heading', {
      level: 1,
      name: 'Elegí qué comer hoy, sumá sellos y canjeá recompensas',
    });
    screen.getByRole('heading', { level: 2, name: 'Explorá tu barrio' });
    await screen.findByText('Todavía no hay comercios publicados');
    await flushSession();
  });

  it('no tiene pie propio: el footer lo pone AppShell', async () => {
    renderWithSession(<HomePage searchParams={searchParams} />);

    expect(screen.queryByRole('contentinfo')).toBeNull();
    await screen.findByText('Todavía no hay comercios publicados');
    await flushSession();
  });
});
