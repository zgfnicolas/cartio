import {
  menuResponseSchema,
  merchantProfileResponseSchema,
  publicReviewListResponseSchema,
} from '@cartio/shared';
import { screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { apiUrl, flushSession, renderWithSession } from '../../../test/session';
import { MerchantProfilePrefetch } from './merchant-profile-prefetch';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  // Next corta el render con un error especial; el test lo reconoce por el mensaje.
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

const apiOrigin = 'https://api.cartio.test';
const base = `${apiOrigin}/api/v1/merchants/cafe-sur`;

const profile = merchantProfileResponseSchema.parse({
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  description: 'Café de especialidad y pastelería casera.',
  address: 'Av. Corrientes 1234',
  location: { longitude: -58.3816, latitude: -34.6037 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  priceRange: 2,
  services: [],
  paymentMethods: [],
  logoUrl: null,
  coverUrl: null,
  openingHours: [],
  averageScore: 4.7,
  reviewCount: 18,
  isNew: false,
  openNow: true,
});
const menu = menuResponseSchema.parse({ merchantId: profile.id, slug: 'cafe-sur', categories: [] });
const reviews = publicReviewListResponseSchema.parse({ items: [], nextCursor: null });

const serveOn = (root: string) =>
  server.use(
    http.get(root, () => HttpResponse.json(profile)),
    http.get(`${root}/menu`, () => HttpResponse.json(menu)),
    http.get(`${root}/reviews`, () => HttpResponse.json(reviews)),
  );

beforeEach(() => {
  vi.stubEnv('API_ORIGIN', apiOrigin);
  vi.stubEnv('PROXY_SECRET', 'secreto-de-prueba');
});

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('MerchantProfilePrefetch (#302, ADR 0014)', () => {
  it('#449 emite los datos estructurados del comercio que leyó', async () => {
    serveOn(base);
    serveOn(apiUrl('/merchants/cafe-sur'));

    const { container } = renderWithSession(await MerchantProfilePrefetch({ slug: 'cafe-sur' }));

    const block = container.querySelector('script[type="application/ld+json"]')!;
    expect(JSON.parse(block.innerHTML)).toMatchObject({
      '@type': 'CafeOrCoffeeShop',
      name: 'Café Sur',
      aggregateRating: { ratingValue: 4.7, reviewCount: 18 },
    });
    await flushSession();
  });

  it('#449 sin perfil del servidor no emite datos estructurados', async () => {
    server.use(
      http.get(base, () => new HttpResponse('', { status: 503 })),
      http.get(`${base}/menu`, () => HttpResponse.json(menu)),
      http.get(`${base}/reviews`, () => HttpResponse.json(reviews)),
    );
    serveOn(apiUrl('/merchants/cafe-sur'));

    const { container } = renderWithSession(await MerchantProfilePrefetch({ slug: 'cafe-sur' }));

    expect(container.querySelector('script[type="application/ld+json"]')).toBeNull();
    await flushSession();
  });

  it('con la API despierta, la ficha ya está en el primer render', async () => {
    serveOn(base);
    // El navegador revalida al hidratar, por el mismo origen.
    serveOn(apiUrl('/merchants/cafe-sur'));

    renderWithSession(await MerchantProfilePrefetch({ slug: 'cafe-sur' }));

    // Síncrono: si los datos vinieran del navegador, esto todavía sería el esqueleto.
    expect(screen.getAllByText('Café Sur').length).toBeGreaterThan(0);
    await flushSession();
  });

  it('con la API dormida cae al comportamiento de siempre: esqueleto y después los datos del navegador', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/merchants/*`, () => new HttpResponse('', { status: 503 })),
    );
    serveOn(apiUrl('/merchants/cafe-sur'));

    renderWithSession(await MerchantProfilePrefetch({ slug: 'cafe-sur' }));

    expect(screen.queryByText('Café Sur')).toBeNull();
    expect((await screen.findAllByText('Café Sur')).length).toBeGreaterThan(0);
    await flushSession();
  });

  it('rn24 un comercio que la API da por inexistente muestra la pantalla de no encontrado', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/merchants/*`, () =>
        HttpResponse.json({ code: 'not_found' }, { status: 404 }),
      ),
    );

    await expect(MerchantProfilePrefetch({ slug: 'cafe-sur' })).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('una API caída no se confunde con un comercio inexistente', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/merchants/*`, () => new HttpResponse('', { status: 500 })),
    );
    serveOn(apiUrl('/merchants/cafe-sur'));

    renderWithSession(await MerchantProfilePrefetch({ slug: 'cafe-sur' }));

    expect((await screen.findAllByText('Café Sur')).length).toBeGreaterThan(0);
    await flushSession();
  });
});
