import { checkoutVisitResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { ApiError } from '../api/api-error';
import { useScanMerchantQr } from './use-scan-merchant-qr';

const merchantId = '00000000-0000-4000-8000-000000000001';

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

describe('useScanMerchantQr', () => {
  it('rn01 rn04 envía token, ubicación precisa, Authorization e Idempotency-Key y devuelve la visita', async () => {
    const captured: {
      auth: string | null;
      idempotencyKey: string | null;
      body: unknown;
    }[] = [];

    const expectedVisit = checkoutVisitResponseSchema.parse({
      visitId: '00000000-0000-4000-8000-000000000010',
      stampId: '00000000-0000-4000-8000-000000000020',
      businessDate: '2026-12-11',
      stampExpiresAt: '2027-03-11T17:00:00.000Z',
    });

    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), async ({ request }) => {
        captured.push({
          auth: request.headers.get('Authorization'),
          idempotencyKey: request.headers.get('Idempotency-Key'),
          body: await request.json(),
        });
        return HttpResponse.json(expectedVisit, { status: 201 });
      }),
    );

    const { result } = renderHook(() => useScanMerchantQr(), {
      wrapper: createSignedInWrapper(),
    });

    let response: unknown;
    await act(async () => {
      response = await result.current.mutateAsync({
        merchantId,
        idempotencyKey: 'scan-key-12345678',
        body: {
          token: 'merchant-jwt-token',
          location: { lat: -34.6037, lng: -58.3816, accuracy: 20 },
        },
      });
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(response).toEqual(expectedVisit);
    expect(result.current.data).toEqual(expectedVisit);
    expect(captured).toEqual([
      {
        auth: 'Bearer token-cliente',
        idempotencyKey: 'scan-key-12345678',
        body: {
          token: 'merchant-jwt-token',
          location: { lat: -34.6037, lng: -58.3816, accuracy: 20 },
        },
      },
    ]);
  });

  it('rn04 propaga ApiError con code outside_geofence', async () => {
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () =>
        problem(403, 'outside_geofence'),
      ),
    );

    const { result } = renderHook(() => useScanMerchantQr(), {
      wrapper: createSignedInWrapper(),
    });

    act(() => {
      result.current.mutate({
        merchantId,
        idempotencyKey: 'scan-key-87654321',
        body: {
          token: 'merchant-jwt-token',
          location: { lat: -34.6037, lng: -58.3816, accuracy: 20 },
        },
      });
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toBeInstanceOf(ApiError);
    expect((result.current.error as ApiError).code).toBe('outside_geofence');
  });

  it('rechaza localmente con validation_failed si el body no cumple el esquema y con invalid_response ante respuesta malformada', async () => {
    const { result } = renderHook(() => useScanMerchantQr(), {
      wrapper: createSignedInWrapper(),
    });

    await expect(
      result.current.mutateAsync({
        merchantId,
        idempotencyKey: 'scan-key-invalido',
        body: {
          token: '',
          location: { lat: 999, lng: -58.3816, accuracy: -1 },
        },
      }),
    ).rejects.toMatchObject({ code: 'validation_failed' });

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(
      http.post(apiUrl(`/merchants/${merchantId}/visits/scan`), () =>
        HttpResponse.json({ visitId: 'no-es-uuid' }, { status: 201 }),
      ),
    );

    await expect(
      result.current.mutateAsync({
        merchantId,
        idempotencyKey: 'scan-key-malformado',
        body: {
          token: 'merchant-jwt-token',
          location: { lat: -34.6037, lng: -58.3816, accuracy: 20 },
        },
      }),
    ).rejects.toMatchObject({ code: 'invalid_response' });
  });
});
