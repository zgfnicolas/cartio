import { stampCardsResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { ApiError } from '../api/api-error';
import { useStampCards } from './use-stamp-cards';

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

describe('useStampCards', () => {
  it('rn06 rn26 obtiene GET /me/stamp-cards con Authorization validado con stampCardsResponseSchema', async () => {
    let capturedAuth: string | null = null;
    const payload = stampCardsResponseSchema.parse({
      items: [
        {
          merchant: {
            id: '00000000-0000-4000-8000-000000000001',
            name: 'Cafetería Andén',
            active: true,
          },
          balance: 5,
          nextExpirationAt: '2027-06-02T15:00:00.000Z',
          rewards: [
            {
              id: '00000000-0000-4000-8000-000000000011',
              name: 'Café con leche',
              stampCost: 8,
              stampsNeeded: 3,
            },
          ],
        },
      ],
    });

    server.use(
      http.get(apiUrl('/me/stamp-cards'), ({ request }) => {
        capturedAuth = request.headers.get('Authorization');
        return HttpResponse.json(payload);
      }),
    );

    const { result } = renderHook(() => useStampCards(), { wrapper: createSignedInWrapper() });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(capturedAuth).toBe('Bearer token-cliente');
    expect(result.current.data).toEqual(payload);
  });

  it('no dispara la consulta cuando enabled es false', async () => {
    const spy = vi.fn();
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => {
        spy();
        return HttpResponse.json({ items: [] });
      }),
    );

    const { result } = renderHook(() => useStampCards({ enabled: false }), {
      wrapper: createSignedInWrapper(),
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();
  });

  it('propaga ApiError ante 403 e invalid_response ante respuesta malformada', async () => {
    server.use(http.get(apiUrl('/me/stamp-cards'), () => problem(403, 'forbidden')));

    const first = renderHook(() => useStampCards(), { wrapper: createSignedInWrapper() });
    await waitFor(() => expect(first.result.current.isError).toBe(true));
    expect(first.result.current.error).toBeInstanceOf(ApiError);
    expect((first.result.current.error as ApiError).code).toBe('forbidden');

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(
      http.get(apiUrl('/me/stamp-cards'), () => HttpResponse.json({ items: [{ balance: -1 }] })),
    );

    const second = renderHook(() => useStampCards(), { wrapper: createSignedInWrapper() });
    await waitFor(() => expect(second.result.current.isError).toBe(true));
    expect((second.result.current.error as ApiError).code).toBe('invalid_response');
  });
});
