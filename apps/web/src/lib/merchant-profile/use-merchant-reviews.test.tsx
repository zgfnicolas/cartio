import { publicReviewListResponseSchema } from '@cartio/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import { createQueryClient } from '../../../app/providers';
import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import type { ApiError } from '../api/api-error';
import { useMerchantReviews } from './use-merchant-reviews';

const reviewA = {
  id: '00000000-0000-4000-8000-000000000101',
  merchantId: '00000000-0000-4000-8000-000000000001',
  authorName: 'Lucía',
  overall: 5,
  food: null,
  service: null,
  ambience: null,
  cleanliness: null,
  valueForMoney: null,
  mealTime: null,
  serviceMode: null,
  occasion: null,
  spendPerPersonCents: null,
  waitTime: null,
  tags: [],
  title: null,
  body: 'Fui al mediodía y el café estaba espectacular, todo salió rapidísimo y muy fresco.',
  wouldReturn: true,
  items: [
    {
      id: '00000000-0000-4000-8000-000000000201',
      menuItemId: null,
      name: 'Flat White',
      score: 5,
      tags: [],
      comment: null,
      recommends: true,
    },
  ],
  photos: [],
  reply: null,
  createdAt: '2026-12-09T18:00:00.000Z',
  editedAt: null,
};

const reviewB = {
  ...reviewA,
  id: '00000000-0000-4000-8000-000000000102',
  authorName: 'Usuario dado de baja',
  overall: 4,
};

function createWrapper() {
  const client = createQueryClient();
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

describe('useMerchantReviews', () => {
  it('carga reseñas validadas con publicReviewListResponseSchema y pagina con nextCursor', async () => {
    const requestedQueries: string[] = [];
    server.use(
      http.get('*/api/v1/merchants/cafe-sur/reviews', ({ request }) => {
        const url = new URL(request.url);
        requestedQueries.push(url.search);
        if (url.searchParams.get('cursor') === 'cursor-2') {
          return HttpResponse.json(
            publicReviewListResponseSchema.parse({ items: [reviewB], nextCursor: null }),
          );
        }
        return HttpResponse.json(
          publicReviewListResponseSchema.parse({ items: [reviewA], nextCursor: 'cursor-2' }),
        );
      }),
    );

    const { result } = renderHook(() => useMerchantReviews('cafe-sur'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.pages[0]?.items[0]?.authorName).toBe('Lucía');
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(requestedQueries).toEqual(['', '?cursor=cursor-2']);
  });

  it('rn24 propaga ApiError 404 sin reintentar y propaga 500', async () => {
    let notFoundCalls = 0;
    server.use(
      http.get('*/api/v1/merchants/inexistente/reviews', () => {
        notFoundCalls += 1;
        return problem(404, 'not_found');
      }),
      http.get('*/api/v1/merchants/error-500/reviews', () => problem(500, 'internal_error')),
    );

    const notFoundHook = renderHook(() => useMerchantReviews('inexistente'), {
      wrapper: createWrapper(),
    });
    const errorHook = renderHook(() => useMerchantReviews('error-500'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(notFoundHook.result.current.isError).toBe(true));
    await waitFor(() => expect(errorHook.result.current.isError).toBe(true));

    expect(notFoundCalls).toBe(1);
    expect((notFoundHook.result.current.error as ApiError).status).toBe(404);
    expect((errorHook.result.current.error as ApiError).code).toBe('internal_error');
  });

  it('rechaza con invalid_response si el payload de la API no cumple el esquema', async () => {
    server.use(
      http.get('*/api/v1/merchants/invalido/reviews', () =>
        HttpResponse.json({
          items: [{ ...reviewA, overall: 6 }],
          nextCursor: null,
        }),
      ),
    );

    const { result } = renderHook(() => useMerchantReviews('invalido'), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect((result.current.error as ApiError).code).toBe('invalid_response');
  });
});
