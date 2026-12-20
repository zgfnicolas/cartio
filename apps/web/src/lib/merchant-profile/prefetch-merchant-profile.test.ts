import {
  menuResponseSchema,
  merchantProfileResponseSchema,
  publicReviewListResponseSchema,
} from '@cartio/shared';
import { hashKey } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { prefetchMerchantProfile } from './prefetch-merchant-profile';
import { merchantProfileKeys } from './profile-keys';

const apiOrigin = 'https://api.cartio.test';
const deps = { apiOrigin, proxySecret: 'secreto-de-prueba' };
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

function serveAll() {
  server.use(
    http.get(base, () => HttpResponse.json(profile)),
    http.get(`${base}/menu`, () => HttpResponse.json(menu)),
    http.get(`${base}/reviews`, () => HttpResponse.json(reviews)),
  );
}

const hashes = (state: Awaited<ReturnType<typeof prefetchMerchantProfile>>['state']) =>
  state?.queries.map((query) => hashKey(query.queryKey)) ?? [];

describe('prefetchMerchantProfile (#302)', () => {
  it('precarga perfil, menú y primera página de reseñas con las claves del navegador', async () => {
    serveAll();

    const { state, notFound } = await prefetchMerchantProfile('cafe-sur', deps);

    expect(notFound).toBe(false);
    expect(hashes(state).sort()).toEqual(
      [
        merchantProfileKeys.detail('cafe-sur'),
        merchantProfileKeys.menu('cafe-sur'),
        merchantProfileKeys.reviews('cafe-sur'),
      ]
        .map((key) => hashKey(key))
        .sort(),
    );
    const detail = state!.queries.find(
      (query) => hashKey(query.queryKey) === hashKey(merchantProfileKeys.detail('cafe-sur')),
    );
    expect(detail?.state.data).toEqual(profile);
  });

  it('pide los tres de forma anónima y con el secreto del proxy', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() =>
      HttpResponse.json(profile),
    );
    server.use(
      http.get(base, handler),
      http.get(`${base}/menu`, () => HttpResponse.json(menu)),
      http.get(`${base}/reviews`, () => HttpResponse.json(reviews)),
    );

    await prefetchMerchantProfile('cafe-sur', deps);

    const request = handler.mock.calls[0]![0].request;
    expect(request.headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');
    expect(request.headers.has('Authorization')).toBe(false);
    expect(request.headers.has('Cookie')).toBe(false);
  });

  it('codifica el slug antes de armar la ruta', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(
      () => new HttpResponse('', { status: 404 }),
    );
    server.use(http.get(`${apiOrigin}/api/v1/merchants/*`, handler));

    await prefetchMerchantProfile('a b/c', deps);

    expect(new URL(handler.mock.calls[0]![0].request.url).pathname).toBe(
      '/api/v1/merchants/a%20b%2Fc',
    );
  });

  it('rn24 un 404 de la API marca el comercio como no encontrado', async () => {
    server.use(
      http.get(base, () => HttpResponse.json({ code: 'not_found' }, { status: 404 })),
      http.get(`${base}/menu`, () => HttpResponse.json({ code: 'not_found' }, { status: 404 })),
      http.get(`${base}/reviews`, () => HttpResponse.json({ code: 'not_found' }, { status: 404 })),
    );

    const result = await prefetchMerchantProfile('cafe-sur', deps);

    expect(result.notFound).toBe(true);
    expect(result.state).toBeNull();
  });

  it('si una de las tres falla, hidrata las otras y no la da por no encontrada', async () => {
    server.use(
      http.get(base, () => HttpResponse.json(profile)),
      http.get(`${base}/menu`, () => new HttpResponse('', { status: 503 })),
      http.get(`${base}/reviews`, () => HttpResponse.json(reviews)),
    );

    const { state, notFound } = await prefetchMerchantProfile('cafe-sur', deps);

    expect(notFound).toBe(false);
    expect(hashes(state)).not.toContain(hashKey(merchantProfileKeys.menu('cafe-sur')));
    expect(hashes(state)).toHaveLength(2);
  });

  it('con la API dormida no hidrata nada ni da el comercio por inexistente', async () => {
    server.use(
      http.get(`${apiOrigin}/api/v1/merchants/*`, () => new HttpResponse('', { status: 502 })),
    );

    await expect(prefetchMerchantProfile('cafe-sur', deps)).resolves.toEqual({
      state: null,
      notFound: false,
    });
  });
});
