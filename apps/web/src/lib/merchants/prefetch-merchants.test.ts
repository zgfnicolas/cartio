import { merchantListResponseSchema } from '@cartio/shared';
import { hashKey, type InfiniteData } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { parseMerchantFilters } from './filters';
import { merchantKeys } from './merchant-keys';
import { prefetchMerchantList, searchParamsReader } from './prefetch-merchants';

const apiOrigin = 'https://api.cartio.test';
const deps = { apiOrigin, proxySecret: 'secreto-de-prueba' };
const listUrl = `${apiOrigin}/api/v1/merchants`;

const merchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe' as const,
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
};
const list = merchantListResponseSchema.parse({ items: [merchant], nextCursor: 'siguiente' });

describe('searchParamsReader', () => {
  it('lee el primer valor, como URLSearchParams.get', () => {
    const reader = searchParamsReader({
      type: ['cafe', 'bakery'],
      openNow: 'true',
      vacio: undefined,
    });

    expect(reader.get('type')).toBe('cafe');
    expect(reader.get('openNow')).toBe('true');
    expect(reader.get('vacio')).toBeNull();
    expect(reader.get('noexiste')).toBeNull();
  });
});

describe('prefetchMerchantList (#302)', () => {
  it('precarga la primera página con los filtros de la URL y el secreto del proxy', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(listUrl, handler));

    const state = await prefetchMerchantList({ type: 'cafe', openNow: 'true' }, deps);

    expect(handler).toHaveBeenCalledOnce();
    const request = handler.mock.calls[0]![0].request;
    expect(new URL(request.url).search).toBe('?type=cafe&openNow=true');
    expect(request.headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');

    expect(state?.queries).toHaveLength(1);
    const query = state!.queries[0]!;
    const data = query.state.data as InfiniteData<typeof list>;
    expect(data.pages).toEqual([list]);
    expect(data.pageParams).toEqual([undefined]);
  });

  it('usa la misma clave que el hook del navegador, o el estado no se encontraría', async () => {
    server.use(http.get(listUrl, () => HttpResponse.json(list)));
    const search = new URLSearchParams('openNow=true&tags=vegan,gluten_free&priceRange=2,1');

    const state = await prefetchMerchantList(
      { openNow: 'true', tags: 'vegan,gluten_free', priceRange: '2,1' },
      deps,
    );

    const clientKey = merchantKeys.list(parseMerchantFilters(search));
    expect(hashKey(state!.queries[0]!.queryKey)).toBe(hashKey(clientKey));
  });

  it('sin filtros precarga la lista pública por defecto', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(listUrl, handler));

    const state = await prefetchMerchantList({}, deps);

    expect(new URL(handler.mock.calls[0]![0].request.url).search).toBe('');
    expect(hashKey(state!.queries[0]!.queryKey)).toBe(hashKey(merchantKeys.list({})));
  });

  it('ignora los filtros inválidos de la URL, igual que el navegador', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(listUrl, handler));

    await prefetchMerchantList({ type: 'no-es-un-tipo', minScore: 'mucho' }, deps);

    expect(new URL(handler.mock.calls[0]![0].request.url).search).toBe('');
  });

  it('en la vista de mapa no pide nada', async () => {
    const handler = vi.fn<(info: { request: Request }) => Response>(() => HttpResponse.json(list));
    server.use(http.get(listUrl, handler));

    await expect(prefetchMerchantList({ view: 'map' }, deps)).resolves.toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  it.each([
    ['una API dormida (503 sin problem+json)', () => new HttpResponse('', { status: 503 })],
    ['un 500', () => HttpResponse.json({ code: 'internal_error' }, { status: 500 })],
    ['una respuesta que no cumple el esquema', () => HttpResponse.json({ items: 'no' })],
  ])('con %s no hidrata nada', async (_case, respond) => {
    server.use(http.get(listUrl, respond));

    await expect(prefetchMerchantList({}, deps)).resolves.toBeNull();
  });

  it('sin API_ORIGIN no pide nada y no hidrata', async () => {
    vi.stubEnv('API_ORIGIN', '');
    try {
      await expect(prefetchMerchantList({})).resolves.toBeNull();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
