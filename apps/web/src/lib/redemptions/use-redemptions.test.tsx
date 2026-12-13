import { customerRedemptionsListResponseSchema, redemptionResponseSchema } from '@cartio/shared';
import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { ApiError } from '../api/api-error';
import { stampCardsQueryKey } from '../stamps/use-stamp-cards';
import {
  pendingRedemptionsQueryKey,
  redemptionDetailQueryKey,
  useCancelRedemption,
  useMerchantDeliveredRedemptions,
  usePendingRedemptions,
  useRedemption,
  useRequestRedemption,
} from './use-redemptions';

const redemptionId = '00000000-0000-4000-8000-000000000001';
const merchantId = '00000000-0000-4000-8000-000000000002';
const rewardId = '00000000-0000-4000-8000-000000000003';

function sampleRedemption(overrides: Record<string, unknown> = {}) {
  return redemptionResponseSchema.parse({
    id: redemptionId,
    merchant: { id: merchantId, name: 'Pizzería Sur' },
    reward: { id: rewardId, name: 'Pizza muzzarella chica' },
    stampCost: 8,
    code: '482913',
    status: 'pending',
    createdAt: '2026-12-12T15:00:00.000Z',
    expiresAt: '2026-12-12T15:15:00.000Z',
    deliveredAt: null,
    cancelledAt: null,
    ...overrides,
  });
}

function createSignedInContext() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return { tab, wrapper: sessionWrapper(tab) };
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('hooks de canjes', () => {
  it('rn07 usePendingRedemptions consulta GET /me/redemptions?status=pending&limit=50 con Authorization', async () => {
    let capturedUrl = '';
    let capturedAuth: string | null = null;
    const payload = customerRedemptionsListResponseSchema.parse({
      items: [sampleRedemption()],
      nextCursor: null,
    });

    server.use(
      http.get(apiUrl('/me/redemptions'), ({ request }) => {
        capturedUrl = request.url;
        capturedAuth = request.headers.get('Authorization');
        return HttpResponse.json(payload);
      }),
    );

    const { wrapper } = createSignedInContext();
    const { result } = renderHook(() => usePendingRedemptions(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(capturedAuth).toBe('Bearer token-cliente');
    expect(new URL(capturedUrl).searchParams.get('status')).toBe('pending');
    expect(new URL(capturedUrl).searchParams.get('limit')).toBe('50');
    expect(result.current.data).toEqual(payload);
  });

  it('useMerchantDeliveredRedemptions filtra entregados por comercio con limit=10 y no consulta sin merchantId', async () => {
    const spy = vi.fn();
    let capturedUrl = '';
    const delivered = sampleRedemption({
      status: 'delivered',
      deliveredAt: '2026-12-12T15:05:00.000Z',
    });

    server.use(
      http.get(apiUrl('/me/redemptions'), ({ request }) => {
        spy();
        capturedUrl = request.url;
        return HttpResponse.json({ items: [delivered], nextCursor: null });
      }),
    );

    const disabled = renderHook(() => useMerchantDeliveredRedemptions(undefined), {
      wrapper: createSignedInContext().wrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(spy).not.toHaveBeenCalled();
    disabled.unmount();

    const active = renderHook(() => useMerchantDeliveredRedemptions(merchantId), {
      wrapper: createSignedInContext().wrapper,
    });
    await waitFor(() => expect(active.result.current.isSuccess).toBe(true));
    const params = new URL(capturedUrl).searchParams;
    expect(params.get('merchantId')).toBe(merchantId);
    expect(params.get('status')).toBe('delivered');
    expect(params.get('limit')).toBe('10');
    expect(active.result.current.data?.items).toEqual([delivered]);
  });

  it('rn07 useRedemption respeta enabled=false, hace polling en pending y se detiene al entregarse o vencer', async () => {
    let calls = 0;
    let delivered = false;
    server.use(
      http.get(apiUrl(`/me/redemptions/${redemptionId}`), () => {
        calls += 1;
        if (!delivered) return HttpResponse.json(sampleRedemption());
        return HttpResponse.json(
          sampleRedemption({
            status: 'delivered',
            deliveredAt: '2026-12-12T15:05:00.000Z',
          }),
        );
      }),
    );

    const disabled = renderHook(() => useRedemption(redemptionId, { enabled: false }), {
      wrapper: createSignedInContext().wrapper,
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(calls).toBe(0);
    disabled.unmount();

    const { result } = renderHook(() => useRedemption(redemptionId, { pollIntervalMs: 40 }), {
      wrapper: createSignedInContext().wrapper,
    });

    await waitFor(() => expect(result.current.data?.status).toBe('pending'));
    delivered = true;
    await waitFor(() => expect(result.current.data?.status).toBe('delivered'));
    const callsAfterDelivered = calls;

    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(calls).toBe(callsAfterDelivered);
  });

  it('rn07 useRequestRedemption envía Idempotency-Key, precarga detalle, invalida caché y propaga 409', async () => {
    let capturedKey: string | null = null;
    let capturedBody: unknown = null;
    const created = sampleRedemption();

    server.use(
      http.post(apiUrl('/me/redemptions'), async ({ request }) => {
        capturedKey = request.headers.get('Idempotency-Key');
        capturedBody = await request.json();
        return HttpResponse.json(created, { status: 201 });
      }),
    );

    const { tab, wrapper } = createSignedInContext();
    tab.queryClient.setQueryData(pendingRedemptionsQueryKey, { items: [], nextCursor: null });
    tab.queryClient.setQueryData(stampCardsQueryKey, { items: [] });

    const { result } = renderHook(() => useRequestRedemption(), { wrapper });

    const response = await act(() =>
      result.current.mutateAsync({ rewardId, idempotencyKey: 'clave-idempotencia-1' }),
    );
    expect(response).toEqual(created);
    expect(capturedKey).toBe('clave-idempotencia-1');
    expect(capturedBody).toEqual({ rewardId });
    expect(tab.queryClient.getQueryData(redemptionDetailQueryKey(created.id))).toEqual(created);
    expect(tab.queryClient.getQueryState(pendingRedemptionsQueryKey)?.isInvalidated).toBe(true);
    expect(tab.queryClient.getQueryState(stampCardsQueryKey)?.isInvalidated).toBe(true);

    server.use(
      http.post(apiUrl('/me/redemptions'), () => problem(409, 'pending_redemption_exists')),
    );
    await expect(
      act(() => result.current.mutateAsync({ rewardId, idempotencyKey: 'clave-idempotencia-2' })),
    ).rejects.toMatchObject({ status: 409, code: 'pending_redemption_exists' });
  });

  it('rn07 useCancelRedemption cancela, actualiza detalle e invalida caché y propaga 409', async () => {
    const cancelled = sampleRedemption({
      status: 'cancelled',
      cancelledAt: '2026-12-12T15:02:00.000Z',
    });

    server.use(
      http.post(apiUrl(`/me/redemptions/${redemptionId}/cancel`), () =>
        HttpResponse.json(cancelled),
      ),
    );

    const { tab, wrapper } = createSignedInContext();
    tab.queryClient.setQueryData(pendingRedemptionsQueryKey, {
      items: [sampleRedemption()],
      nextCursor: null,
    });
    tab.queryClient.setQueryData(stampCardsQueryKey, { items: [] });

    const { result } = renderHook(() => useCancelRedemption(), { wrapper });

    const response = await act(() => result.current.mutateAsync(redemptionId));
    expect(response).toEqual(cancelled);
    expect(tab.queryClient.getQueryData(redemptionDetailQueryKey(redemptionId))).toEqual(cancelled);
    expect(tab.queryClient.getQueryState(pendingRedemptionsQueryKey)?.isInvalidated).toBe(true);
    expect(tab.queryClient.getQueryState(stampCardsQueryKey)?.isInvalidated).toBe(true);

    server.use(
      http.post(apiUrl(`/me/redemptions/${redemptionId}/cancel`), () =>
        problem(409, 'redemption_already_delivered'),
      ),
    );
    let caught: unknown;
    try {
      await act(() => result.current.mutateAsync(redemptionId));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ApiError);
    expect((caught as ApiError).code).toBe('redemption_already_delivered');
  });
});
