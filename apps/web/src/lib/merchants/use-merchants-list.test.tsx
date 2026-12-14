import { merchantListResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { ApiError } from '../api/api-error';
import { useMerchantsList } from './use-merchants-list';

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
};

function createWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useMerchantsList', () => {
  it('manda los filtros a la API y pagina con nextCursor', async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get('*/api/v1/merchants', ({ request }) => {
        const url = new URL(request.url);
        requestedUrls.push(url.search);
        if (url.searchParams.get('cursor') === 'page-2') {
          return HttpResponse.json({ items: [merchantB], nextCursor: null });
        }
        return HttpResponse.json({ items: [merchantA], nextCursor: 'page-2' });
      }),
    );

    const { result } = renderHook(() => useMerchantsList({ type: 'cafe', openNow: true }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages[0]?.items).toHaveLength(1);
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(requestedUrls).toEqual([
      '?type=cafe&openNow=true',
      '?type=cafe&openNow=true&cursor=page-2',
    ]);
  });

  it('propaga ApiError cuando la API responde con problem+json', async () => {
    server.use(http.get('*/api/v1/merchants', () => problem(500, 'internal_error')));

    const { result } = renderHook(() => useMerchantsList({}), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).code).toBe('internal_error');
  });

  it('valida la respuesta con merchantListResponseSchema', async () => {
    server.use(
      http.get('*/api/v1/merchants', () =>
        HttpResponse.json(
          merchantListResponseSchema.parse({ items: [merchantA], nextCursor: null }),
        ),
      ),
    );

    const { result } = renderHook(() => useMerchantsList({}), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages[0]?.items[0]?.slug).toBe('cafe-sur');
  });

  it('no dispara pedidos HTTP cuando enabled es false', async () => {
    let requests = 0;
    server.use(
      http.get('*/api/v1/merchants', () => {
        requests += 1;
        return HttpResponse.json({ items: [merchantA], nextCursor: null });
      }),
    );

    const { result } = renderHook(() => useMerchantsList({}, { enabled: false }), {
      wrapper: createWrapper(),
    });

    await act(async () => {
      await Promise.resolve();
    });
    expect(requests).toBe(0);
    expect(result.current.fetchStatus).toBe('idle');
  });
});
