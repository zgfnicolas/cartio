import { nearbyMerchantsResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { ApiError } from '../api/api-error';
import { merchantKeys } from './merchant-keys';
import { toNearbyMerchantsRequestBody, useNearbyMerchantsList } from './use-nearby-merchants-list';

const merchantA = {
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
  distanceMeters: 220,
};

const merchantB = {
  ...merchantA,
  id: '00000000-0000-4000-8000-000000000002',
  slug: 'heladeria-norte',
  name: 'Heladería Norte',
  typeSlug: 'ice_cream_shop' as const,
  averageScore: null,
  reviewCount: 1,
  isNew: true,
  openNow: false,
  distanceMeters: 1450,
};

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useNearbyMerchantsList', () => {
  it('no dispara pedidos cuando location es null o enabled es false', async () => {
    let requests = 0;
    server.use(
      http.post('*/api/v1/merchants/nearby', () => {
        requests += 1;
        return HttpResponse.json({ items: [merchantA], nextCursor: null });
      }),
    );

    const wrapper = createWrapper();
    const withoutLocation = renderHook(() => useNearbyMerchantsList({}, null), { wrapper });
    const disabled = renderHook(
      () =>
        useNearbyMerchantsList({}, { longitude: -58.834, latitude: -27.469 }, { enabled: false }),
      { wrapper },
    );

    await act(async () => {
      await Promise.resolve();
    });
    expect(requests).toBe(0);
    expect(withoutLocation.result.current.fetchStatus).toBe('idle');
    expect(disabled.result.current.fetchStatus).toBe('idle');
  });

  it('rnf09 manda ubicación redondeada y filtros en el body del POST y pagina con cursor', async () => {
    const seenUrls: string[] = [];
    const seenBodies: unknown[] = [];

    server.use(
      http.post('*/api/v1/merchants/nearby', async ({ request }) => {
        seenUrls.push(new URL(request.url).search);
        const body = (await request.json()) as { cursor?: string };
        seenBodies.push(body);
        if (body.cursor === 'page-2') {
          return HttpResponse.json(
            nearbyMerchantsResponseSchema.parse({ items: [merchantB], nextCursor: null }),
          );
        }
        return HttpResponse.json(
          nearbyMerchantsResponseSchema.parse({ items: [merchantA], nextCursor: 'page-2' }),
        );
      }),
    );

    const { result } = renderHook(
      () =>
        useNearbyMerchantsList(
          {
            q: 'cafe sur',
            type: 'cafe',
            openNow: true,
            minScore: 4,
            priceRange: [3, 1, 3],
            tags: ['vegan', 'gluten_free', 'vegan'],
          },
          { longitude: -58.83412, latitude: -27.46927 },
        ),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages[0]?.items[0]?.distanceMeters).toBe(220);
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(seenUrls).toEqual(['', '']);
    expect(seenBodies).toEqual([
      {
        location: { longitude: -58.834, latitude: -27.469 },
        radiusMeters: 10_000,
        limit: 20,
        q: 'cafe sur',
        type: 'cafe',
        openNow: true,
        minScore: 4,
        priceRange: [1, 3],
        tags: ['gluten_free', 'vegan'],
      },
      {
        location: { longitude: -58.834, latitude: -27.469 },
        radiusMeters: 10_000,
        limit: 20,
        q: 'cafe sur',
        type: 'cafe',
        openNow: true,
        minScore: 4,
        priceRange: [1, 3],
        tags: ['gluten_free', 'vegan'],
        cursor: 'page-2',
      },
    ]);
  });

  it('rnf09 manda radiusMeters personalizado en el body del POST y diferencia la clave de caché', async () => {
    const seenUrls: string[] = [];
    const seenBodies: unknown[] = [];

    server.use(
      http.post('*/api/v1/merchants/nearby', async ({ request }) => {
        seenUrls.push(new URL(request.url).search);
        seenBodies.push(await request.json());
        return HttpResponse.json(
          nearbyMerchantsResponseSchema.parse({ items: [merchantA], nextCursor: null }),
        );
      }),
    );

    const loc = { longitude: -58.834, latitude: -27.469 };
    expect(merchantKeys.nearby({}, loc)).toEqual(merchantKeys.nearby({}, loc, 10_000));
    expect(merchantKeys.nearby({}, loc, 2000)).not.toEqual(merchantKeys.nearby({}, loc, 10_000));
    expect(toNearbyMerchantsRequestBody({}, loc, undefined, 2000).radiusMeters).toBe(2000);

    const { result } = renderHook(() => useNearbyMerchantsList({}, loc, { radiusMeters: 2000 }), {
      wrapper: createWrapper(),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(seenUrls).toEqual(['']);
    expect(seenBodies).toEqual([
      {
        location: loc,
        radiusMeters: 2000,
        limit: 20,
      },
    ]);
  });

  it('rechaza con ApiError invalid_response si falta distanceMeters en la respuesta', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { distanceMeters: _omitted, ...invalidMerchant } = merchantA;
    void _omitted;

    server.use(
      http.post('*/api/v1/merchants/nearby', () =>
        HttpResponse.json({ items: [invalidMerchant], nextCursor: null }),
      ),
    );

    const { result } = renderHook(
      () => useNearbyMerchantsList({}, { longitude: -58.834, latitude: -27.469 }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).code).toBe('invalid_response');
    expect(errorSpy).toHaveBeenCalledTimes(1);
  });

  it('propaga ApiError cuando la API responde con problem+json', async () => {
    server.use(http.post('*/api/v1/merchants/nearby', () => problem(500, 'internal_error')));

    const { result } = renderHook(
      () => useNearbyMerchantsList({}, { longitude: -58.834, latitude: -27.469 }),
      { wrapper: createWrapper() },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).code).toBe('internal_error');
  });
});
