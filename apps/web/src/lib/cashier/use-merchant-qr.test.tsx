import { merchantQrResponseSchema } from '@cartio/shared';
import { onlineManager } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { ApiError } from '../api/api-error';
import {
  MERCHANT_QR_POLL_MS,
  MERCHANT_QR_REFRESH_MS,
  MERCHANT_QR_TTL_MS,
  useMerchantQr,
} from './use-merchant-qr';

const merchantId = '0b6c5a1e-8f4e-4a57-9a3b-2c1d4e5f6a7b';
const jti1 = '11111111-1111-4111-8111-111111111111';
const jti2 = '22222222-2222-4222-8222-222222222222';
const qrPath = `/merchants/${merchantId}/qr`;
const BASE_TIME = Date.UTC(2026, 11, 13, 16, 0, 0);

const expiresAtFromNow = () => new Date(Date.now() + MERCHANT_QR_TTL_MS).toISOString();

afterEach(() => {
  vi.useRealTimers();
  onlineManager.setOnline(true);
  localStorage.clear();
});

function createOperatorTab() {
  const tab = createTab();
  tab.session.setAccessToken('token-operador');
  tab.hint.set();
  return tab;
}

describe('useMerchantQr', () => {
  it('no emite el QR cuando enabled es false', async () => {
    const spy = vi.fn();
    server.use(
      http.post(apiUrl(qrPath), () => {
        spy();
        return HttpResponse.json({
          token: 'no',
          jti: jti1,
          expiresAt: expiresAtFromNow(),
        });
      }),
    );

    const { result } = renderHook(() => useMerchantQr(merchantId, false), {
      wrapper: sessionWrapper(createOperatorTab()),
    });

    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    expect(result.current.qr).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('rn03 emite el QR con Authorization, valida el esquema y no lo conserva en caché al desmontar', async () => {
    const authorizations: (string | null)[] = [];
    let calls = 0;
    server.use(
      http.post(apiUrl(qrPath), ({ request }) => {
        calls += 1;
        authorizations.push(request.headers.get('Authorization'));
        return HttpResponse.json(
          merchantQrResponseSchema.parse({
            token: `merchant-token-${calls}`,
            jti: calls === 1 ? jti1 : jti2,
            expiresAt: expiresAtFromNow(),
          }),
          { status: 201 },
        );
      }),
      http.get(apiUrl(`${qrPath}/:jti`), () => HttpResponse.json({ status: 'pending' })),
    );

    const wrapper = sessionWrapper(createOperatorTab());
    const first = renderHook(() => useMerchantQr(merchantId, true), { wrapper });
    await waitFor(() => expect(first.result.current.qr?.token).toBe('merchant-token-1'));
    expect(authorizations).toEqual(['Bearer token-operador']);

    first.unmount();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

    const second = renderHook(() => useMerchantQr(merchantId, true), { wrapper });
    expect(second.result.current.qr).toBeNull();
    await waitFor(() => expect(second.result.current.qr?.token).toBe('merchant-token-2'));
    expect(calls).toBe(2);
  });

  it('rn01 y rn03 renueva cada 30 s, consulta estado cada 2 s y detiene todo al pasar a used', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(BASE_TIME);
    let issued = 0;
    let polled = 0;
    server.use(
      http.post(apiUrl(qrPath), () => {
        issued += 1;
        return HttpResponse.json(
          {
            token: `qr-${issued}`,
            jti: issued === 1 ? jti1 : jti2,
            expiresAt: expiresAtFromNow(),
          },
          { status: 201 },
        );
      }),
      http.get(apiUrl(`${qrPath}/:jti`), () => {
        polled += 1;
        if (issued >= 2 && polled >= 1) {
          return HttpResponse.json({ status: 'used', firstName: 'Ana' });
        }
        return HttpResponse.json({ status: 'pending' });
      }),
    );

    const { result } = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });

    await waitFor(() => expect(result.current.qr?.jti).toBe(jti1));
    await waitFor(() => expect(polled).toBe(1));

    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_POLL_MS));
    await waitFor(() => expect(polled).toBe(2));
    expect(result.current.usedBy).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    await waitFor(() => expect(result.current.qr?.jti).toBe(jti2));
    await waitFor(() => expect(result.current.usedBy).toBe('Ana'));

    const issuedAtUsed = issued;
    const polledAtUsed = polled;
    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    expect(issued).toBe(issuedAtUsed);
    expect(polled).toBe(polledAtUsed);
  });

  it('rn03 detecta used del jti anterior durante la ventana de solapamiento tras rotar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(BASE_TIME);
    let issued = 0;
    let firstUsed = false;
    server.use(
      http.post(apiUrl(qrPath), () => {
        issued += 1;
        return HttpResponse.json(
          {
            token: `qr-${issued}`,
            jti: issued === 1 ? jti1 : jti2,
            expiresAt: expiresAtFromNow(),
          },
          { status: 201 },
        );
      }),
      http.get(apiUrl(`${qrPath}/:jti`), ({ params }) => {
        if (params.jti === jti1 && firstUsed) {
          return HttpResponse.json({ status: 'used', firstName: 'Sofía' });
        }
        return HttpResponse.json({ status: 'pending' });
      }),
    );

    const { result } = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });

    await waitFor(() => expect(result.current.qr?.jti).toBe(jti1));

    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    await waitFor(() => expect(result.current.qr?.jti).toBe(jti2));

    firstUsed = true;
    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_POLL_MS));
    await waitFor(() => expect(result.current.usedBy).toBe('Sofía'));
  });

  it('rn03 ante expired del servidor detiene emisiones hasta regenerate()', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(BASE_TIME);
    let issued = 0;
    let polls = 0;
    server.use(
      http.post(apiUrl(qrPath), () => {
        issued += 1;
        return HttpResponse.json(
          {
            token: `qr-${issued}`,
            jti: issued === 1 ? jti1 : jti2,
            expiresAt: expiresAtFromNow(),
          },
          { status: 201 },
        );
      }),
      http.get(apiUrl(`${qrPath}/:jti`), ({ params }) => {
        polls += 1;
        return HttpResponse.json({ status: params.jti === jti1 ? 'expired' : 'pending' });
      }),
    );

    const { result } = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });

    await waitFor(() => expect(result.current.expired).toBe(true));

    const issuedAtExpired = issued;
    const pollsAtExpired = polls;
    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await act(() => Promise.resolve());
    expect(issued).toBe(issuedAtExpired);
    expect(polls).toBe(pollsAtExpired);

    act(() => result.current.regenerate());
    await waitFor(() => expect(result.current.qr?.jti).toBe(jti2));
    expect(result.current.expired).toBe(false);
  });

  it('rn03 mantiene el QR si falla la renovación a los 30 s, vence a los 60 s y detiene todo hasta regenerar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(BASE_TIME);
    let issued = 0;
    let polls = 0;
    let failRenewal = true;
    server.use(
      http.post(apiUrl(qrPath), () => {
        issued += 1;
        if (issued >= 2 && failRenewal) return problem(503, 'checkout_unavailable');
        return HttpResponse.json(
          {
            token: `qr-${issued}`,
            jti: issued === 1 ? jti1 : jti2,
            expiresAt: expiresAtFromNow(),
          },
          { status: 201 },
        );
      }),
      http.get(apiUrl(`${qrPath}/:jti`), () => {
        polls += 1;
        return HttpResponse.json({ status: 'pending' });
      }),
    );

    const { result } = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });

    await waitFor(() => expect(result.current.qr?.jti).toBe(jti1));

    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.qr?.jti).toBe(jti1);
    expect(result.current.expired).toBe(false);

    await act(() =>
      vi.advanceTimersByTimeAsync(MERCHANT_QR_TTL_MS - MERCHANT_QR_REFRESH_MS - 1_000),
    );
    expect(result.current.expired).toBe(false);

    await act(() => vi.advanceTimersByTimeAsync(1_100));
    expect(result.current.expired).toBe(true);

    const issuedAtExpired = issued;
    const pollsAtExpired = polls;
    await act(() => vi.advanceTimersByTimeAsync(MERCHANT_QR_REFRESH_MS));
    expect(issued).toBe(issuedAtExpired);
    expect(polls).toBe(pollsAtExpired);

    failRenewal = false;
    act(() => result.current.regenerate());
    await waitFor(() => expect(result.current.qr?.jti).toBe(jti2));
    expect(result.current.expired).toBe(false);
  });

  it.each([403, 404] as const)(
    'rn21 y rn24 marca accessLost y detiene operaciones ante %i al emitir',
    async (status) => {
      const code = status === 403 ? 'forbidden' : 'not_found';
      const pollSpy = vi.fn();
      server.use(
        http.post(apiUrl(qrPath), () => problem(status, code)),
        http.get(apiUrl(`${qrPath}/:jti`), () => {
          pollSpy();
          return HttpResponse.json({ status: 'pending' });
        }),
      );

      const { result } = renderHook(() => useMerchantQr(merchantId, true), {
        wrapper: sessionWrapper(createOperatorTab()),
      });

      await waitFor(() => expect(result.current.accessLost).toBe(true));
      expect(pollSpy).not.toHaveBeenCalled();
    },
  );

  it.each([403, 404] as const)(
    'rn21 y rn24 marca accessLost ante %i en el polling',
    async (status) => {
      const code = status === 403 ? 'forbidden' : 'not_found';
      server.use(
        http.post(apiUrl(qrPath), () =>
          HttpResponse.json(
            { token: 'qr-1', jti: jti1, expiresAt: expiresAtFromNow() },
            { status: 201 },
          ),
        ),
        http.get(apiUrl(`${qrPath}/:jti`), () => problem(status, code)),
      );

      const { result } = renderHook(() => useMerchantQr(merchantId, true), {
        wrapper: sessionWrapper(createOperatorTab()),
      });

      await waitFor(() => expect(result.current.accessLost).toBe(true));
    },
  );

  it('no marca accessLost ante 403 proxy_required y propaga ApiError ante 503', async () => {
    server.use(http.post(apiUrl(qrPath), () => problem(403, 'proxy_required')));
    const proxy = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });
    await waitFor(() => expect(proxy.result.current.isError).toBe(true));
    expect(proxy.result.current.accessLost).toBe(false);
    proxy.unmount();

    server.use(http.post(apiUrl(qrPath), () => problem(503, 'checkout_unavailable')));
    const unavailable = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });
    await waitFor(() => expect(unavailable.result.current.isError).toBe(true));
    expect(unavailable.result.current.error).toBeInstanceOf(ApiError);
    if (unavailable.result.current.error instanceof ApiError) {
      expect(unavailable.result.current.error.code).toBe('checkout_unavailable');
    }
    expect(unavailable.result.current.accessLost).toBe(false);
  });

  it('marca isPaused sin conexión inicial y pollFailed si falla el polling con QR activo', async () => {
    act(() => onlineManager.setOnline(false));
    const offline = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });
    await waitFor(() => expect(offline.result.current.isPaused).toBe(true));
    expect(offline.result.current.pollFailed).toBe(false);
    offline.unmount();

    act(() => onlineManager.setOnline(true));
    server.use(
      http.post(apiUrl(qrPath), () =>
        HttpResponse.json(
          { token: 'qr-ok', jti: jti1, expiresAt: expiresAtFromNow() },
          { status: 201 },
        ),
      ),
      http.get(apiUrl(`${qrPath}/:jti`), () => problem(500, 'internal_error')),
    );

    const pollError = renderHook(() => useMerchantQr(merchantId, true), {
      wrapper: sessionWrapper(createOperatorTab()),
    });
    await waitFor(() => expect(pollError.result.current.pollFailed).toBe(true));
  });
});
