import { customerVisitHistoryResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { ApiError } from '../api/api-error';
import { useVisitHistory } from './use-visit-history';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

function createSignedInWrapper() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return sessionWrapper(tab);
}

describe('useVisitHistory', () => {
  it('rn25 consulta GET /me/visits con limit=20 por defecto, Authorization y pagina con nextCursor', async () => {
    const seenUrls: string[] = [];
    const seenAuth: (string | null)[] = [];

    server.use(
      http.get(apiUrl('/me/visits'), ({ request }) => {
        const url = new URL(request.url);
        seenUrls.push(url.search);
        seenAuth.push(request.headers.get('Authorization'));

        if (!url.searchParams.get('cursor')) {
          return HttpResponse.json(
            customerVisitHistoryResponseSchema.parse({
              items: [
                {
                  visitId: '00000000-0000-4000-8000-000000000001',
                  createdAt: '2026-12-11T12:14:00.000Z',
                  businessDate: '2026-12-11',
                  voided: false,
                  merchant: {
                    id: '00000000-0000-4000-8000-000000000010',
                    name: 'Cafetería Andén',
                  },
                },
              ],
              nextCursor: 'cursor-pagina-2',
            }),
          );
        }

        return HttpResponse.json(
          customerVisitHistoryResponseSchema.parse({
            items: [
              {
                visitId: '00000000-0000-4000-8000-000000000002',
                createdAt: '2026-12-10T18:30:00.000Z',
                businessDate: '2026-12-10',
                voided: true,
                merchant: {
                  id: '00000000-0000-4000-8000-000000000011',
                  name: 'Pizzería Sur',
                },
              },
            ],
            nextCursor: null,
          }),
        );
      }),
    );

    const { result } = renderHook(() => useVisitHistory(), {
      wrapper: createSignedInWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(true);
    expect(result.current.data?.pages[0]?.items).toHaveLength(1);

    await act(async () => {
      await result.current.fetchNextPage();
    });

    await waitFor(() => expect(result.current.data?.pages).toHaveLength(2));
    expect(result.current.hasNextPage).toBe(false);
    expect(result.current.data?.pages[1]?.items[0]?.voided).toBe(true);
    expect(seenUrls).toEqual(['?limit=20', '?limit=20&cursor=cursor-pagina-2']);
    expect(seenAuth).toEqual(['Bearer token-cliente', 'Bearer token-cliente']);
  });

  it('no dispara la consulta cuando enabled es false', async () => {
    const spy = vi.fn();
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        spy();
        return HttpResponse.json({ items: [], nextCursor: null });
      }),
    );

    const { result } = renderHook(() => useVisitHistory({ enabled: false }), {
      wrapper: createSignedInWrapper(),
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();
  });

  it('propaga ApiError ante 500 e invalid_response ante respuesta malformada', async () => {
    server.use(http.get(apiUrl('/me/visits'), () => problem(500, 'internal_error')));

    const first = renderHook(() => useVisitHistory(), { wrapper: createSignedInWrapper() });
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(first.result.current.error).toBeInstanceOf(ApiError);
    expect((first.result.current.error as ApiError).code).toBe('internal_error');

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(http.get(apiUrl('/me/visits'), () => HttpResponse.json({ items: 'malformado' })));

    const second = renderHook(() => useVisitHistory(), { wrapper: createSignedInWrapper() });
    await waitFor(() => expect(second.result.current.isError).toBe(true));
    expect((second.result.current.error as ApiError).code).toBe('invalid_response');
  });
});
