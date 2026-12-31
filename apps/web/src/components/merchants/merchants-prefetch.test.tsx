import { merchantCategoryLeadersResponseSchema, merchantListResponseSchema } from '@cartio/shared';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { apiUrl, flushSession, renderWithSession } from '../../../test/session';
import { MerchantsPrefetch } from './merchants-prefetch';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/comercios',
  useRouter: () => ({ push: vi.fn() }),
}));

const apiOrigin = 'https://api.cartio.test';
const list = merchantListResponseSchema.parse({
  items: [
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
  nextCursor: null,
});

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  // El navegador revalida al hidratar: el listado se vuelve a pedir por el mismo origen.
  server.use(
    http.get(apiUrl('/merchants'), () => HttpResponse.json(list)),
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json(
        merchantCategoryLeadersResponseSchema.parse({
          categories: [],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('MerchantsPrefetch (#302, ADR 0014)', () => {
  it('con la API despierta, las tarjetas ya están en el primer render, sin esperar al navegador', async () => {
    server.use(http.get(`${apiOrigin}/api/v1/merchants`, () => HttpResponse.json(list)));

    renderWithSession(await MerchantsPrefetch({ searchParams: Promise.resolve({}) }));

    // Síncrono: si los datos vinieran del navegador, esto todavía sería el esqueleto.
    screen.getByText('Café Sur');
    screen.getByRole('navigation', { name: 'Catálogos' });
    await flushSession();
  });

  it('con la API dormida cae al comportamiento de siempre: esqueleto y después los datos del navegador', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/merchants`, () => new HttpResponse('', { status: 503 })),
    );

    renderWithSession(await MerchantsPrefetch({ searchParams: Promise.resolve({}) }));

    expect(screen.queryByText('Café Sur')).toBeNull();
    await screen.findByText('Café Sur');
    await flushSession();
  });

  it('pasa los filtros de la URL a la API', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(`${apiOrigin}/api/v1/merchants`, handler));

    renderWithSession(
      await MerchantsPrefetch({ searchParams: Promise.resolve({ type: 'cafe', openNow: 'true' }) }),
    );

    expect(new URL(handler.mock.calls[0]![0].request.url).search).toBe('?type=cafe&openNow=true');
    await screen.findByText('Café Sur');
    await flushSession();
  });
});
