import { customerQrResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import type { ApiError } from '../api/api-error';
import { useCustomerQr } from './use-customer-qr';

afterEach(() => {
  localStorage.clear();
});

function createSignedInTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return tab;
}

describe('useCustomerQr', () => {
  it('rn03 emite un token QR con Authorization y lo valida con customerQrResponseSchema', async () => {
    const authorizations: (string | null)[] = [];
    server.use(
      http.post(apiUrl('/me/qr'), ({ request }) => {
        authorizations.push(request.headers.get('Authorization'));
        return HttpResponse.json(
          customerQrResponseSchema.parse({
            token: 'qr-token-1',
            expiresAt: '2026-12-11T16:31:00.000Z',
          }),
        );
      }),
    );

    const { result } = renderHook(() => useCustomerQr(true), {
      wrapper: sessionWrapper(createSignedInTab()),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authorizations).toEqual(['Bearer token-cliente']);
    expect(result.current.data).toEqual({
      token: 'qr-token-1',
      expiresAt: '2026-12-11T16:31:00.000Z',
    });
  });

  it('rn03 no conserva en caché un token de un solo uso al desmontar y volver a montar (gcTime: 0)', async () => {
    let calls = 0;
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        calls += 1;
        return HttpResponse.json(
          customerQrResponseSchema.parse({
            token: `qr-unico-${calls}`,
            expiresAt: '2026-12-11T16:31:00.000Z',
          }),
        );
      }),
    );

    const wrapper = sessionWrapper(createSignedInTab());
    const first = renderHook(() => useCustomerQr(true), { wrapper });
    await waitFor(() => expect(first.result.current.data?.token).toBe('qr-unico-1'));

    first.unmount();
    // Deja correr el GC de TanStack Query (`gcTime: 0`).
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

    const second = renderHook(() => useCustomerQr(true), { wrapper });
    expect(second.result.current.data).toBeUndefined();
    await waitFor(() => expect(second.result.current.data?.token).toBe('qr-unico-2'));
    expect(calls).toBe(2);
  });

  it('no hace pedidos cuando enabled es false', async () => {
    const spy = vi.fn();
    server.use(
      http.post(apiUrl('/me/qr'), () => {
        spy();
        return HttpResponse.json({ token: 'no', expiresAt: '2026-12-11T16:31:00.000Z' });
      }),
    );

    const { result } = renderHook(() => useCustomerQr(false), {
      wrapper: sessionWrapper(createSignedInTab()),
    });

    await act(() => Promise.resolve());
    expect(result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();
  });

  it('propaga ApiError ante 403, 500 e invalid_response ante respuesta malformada', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => problem(403, 'forbidden')));
    const forbidden = renderHook(() => useCustomerQr(true), {
      wrapper: sessionWrapper(createSignedInTab()),
    });
    await waitFor(() => expect(forbidden.result.current.isError).toBe(true));
    expect((forbidden.result.current.error as ApiError).code).toBe('forbidden');

    server.use(http.post(apiUrl('/me/qr'), () => problem(500, 'internal_error')));
    const serverError = renderHook(() => useCustomerQr(true), {
      wrapper: sessionWrapper(createSignedInTab()),
    });
    await waitFor(() => expect(serverError.result.current.isError).toBe(true));
    expect((serverError.result.current.error as ApiError).code).toBe('internal_error');

    server.use(http.post(apiUrl('/me/qr'), () => HttpResponse.json({ token: '' })));
    const invalid = renderHook(() => useCustomerQr(true), {
      wrapper: sessionWrapper(createSignedInTab()),
    });
    await waitFor(() => expect(invalid.result.current.isError).toBe(true));
    expect((invalid.result.current.error as ApiError).code).toBe('invalid_response');
  });
});
