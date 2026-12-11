import { customerQrResponseSchema } from '@cartio/shared';
import { renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import type { ApiError } from '../api/api-error';
import { useCustomerQr } from './use-customer-qr';

afterEach(() => {
  localStorage.clear();
});

function createSignedInWrapper() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return sessionWrapper(tab);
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
      wrapper: createSignedInWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(authorizations).toEqual(['Bearer token-cliente']);
    expect(result.current.data).toEqual({
      token: 'qr-token-1',
      expiresAt: '2026-12-11T16:31:00.000Z',
    });
  });

  it('no hace pedidos cuando enabled es false', () => {
    const { result } = renderHook(() => useCustomerQr(false), {
      wrapper: createSignedInWrapper(),
    });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it('propaga ApiError ante 403/500 e invalid_response ante respuesta malformada', async () => {
    server.use(http.post(apiUrl('/me/qr'), () => problem(403, 'forbidden')));

    const forbidden = renderHook(() => useCustomerQr(true), {
      wrapper: createSignedInWrapper(),
    });
    await waitFor(() => expect(forbidden.result.current.isError).toBe(true));
    expect((forbidden.result.current.error as ApiError).code).toBe('forbidden');

    server.use(http.post(apiUrl('/me/qr'), () => HttpResponse.json({ token: '' })));
    const invalid = renderHook(() => useCustomerQr(true), {
      wrapper: createSignedInWrapper(),
    });
    await waitFor(() => expect(invalid.result.current.isError).toBe(true));
    expect((invalid.result.current.error as ApiError).code).toBe('invalid_response');
  });
});
