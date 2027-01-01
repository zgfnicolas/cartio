import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { apiUrl, flushSession, renderWithSession } from '../../../test/session';
import { HomePrefetch } from './home-prefetch';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn() }),
}));

const apiOrigin = 'https://api.cartio.test';
const highlights = {
  merchants: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      slug: 'cafe-sur',
      name: 'Café Sur',
      typeSlug: 'cafe',
      address: 'Av. Corrientes 1234',
      priceRange: 2,
      logoUrl: null,
      coverUrl: null,
      averageScore: 4.5,
      reviewCount: 12,
      isNew: false,
      openNow: true,
    },
  ],
  menuItems: [],
};

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  server.use(
    http.get(apiUrl('/home/highlights'), () => HttpResponse.json(highlights)),
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json({ categories: [], leaders: [], stampsPodium: [] }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('HomePrefetch (#446, ADR 0014)', () => {
  it('con la API despierta, los destacados ya están en el primer render', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/home/highlights`, () => HttpResponse.json(highlights)),
    );

    renderWithSession(await HomePrefetch({ hasSessionCookie: false }));

    // Síncrono: si los datos vinieran del navegador, esto todavía sería el esqueleto.
    screen.getByText('Café Sur');
    await flushSession();
  });

  it('con la API dormida los pide el navegador', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/home/highlights`, () => new HttpResponse('', { status: 503 })),
    );

    renderWithSession(await HomePrefetch({ hasSessionCookie: false }));

    expect(screen.queryByText('Café Sur')).toBeNull();
    await screen.findByText('Café Sur');
    await flushSession();
  });
});
