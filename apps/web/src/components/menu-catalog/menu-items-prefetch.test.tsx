import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { apiUrl, flushSession, renderWithSession } from '../../../test/session';
import { MenuItemsPrefetch } from './menu-items-prefetch';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams('tag=vegan'),
  usePathname: () => '/platos',
  useRouter: () => ({ push: vi.fn() }),
}));

const apiOrigin = 'https://api.cartio.test';
const list = {
  items: [
    {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Milanesa de berenjena',
      description: null,
      priceCents: 950000,
      photoUrl: null,
      tags: ['vegan'],
      categoryName: 'Minutas',
      averageScore: null,
      reviewCount: 0,
      isNew: true,
      merchant: {
        id: '22222222-2222-4222-8222-222222222222',
        slug: 'bodegon-centro',
        name: 'Bodegón Centro',
        typeSlug: 'restaurant',
        address: 'Salta 500',
        priceRange: 2,
        logoUrl: null,
        openNow: true,
        featuredReward: null,
      },
    },
  ],
  nextCursor: null,
};

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
  server.use(
    http.get(apiUrl('/menu-items'), () => HttpResponse.json(list)),
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json({ categories: [], leaders: [], stampsPodium: [] }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

const searchParams = Promise.resolve({ tag: 'vegan' });

describe('MenuItemsPrefetch (#446, ADR 0014)', () => {
  it('pide los filtros de la URL y el plato ya está en el primer render', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(`${apiOrigin}/api/v1/menu-items`, handler));

    renderWithSession(await MenuItemsPrefetch({ searchParams }));

    // Síncrono: si la clave del servidor no fuera la de la pantalla, habría un esqueleto.
    screen.getByRole('heading', { level: 2, name: 'Milanesa de berenjena' });
    // RN-14: sin 3 reseñas figura como "Nuevo".
    screen.getByText('Nuevo');
    expect(new URL(handler.mock.calls[0]![0].request.url).search).toBe('?tag=vegan&limit=9');
    await flushSession();
  });

  it('con la API dormida los pide el navegador', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/menu-items`, () => new HttpResponse('', { status: 503 })),
    );

    renderWithSession(await MenuItemsPrefetch({ searchParams }));

    expect(screen.queryByText('Milanesa de berenjena')).toBeNull();
    await screen.findByText('Milanesa de berenjena');
    await flushSession();
  });
});
