import { customerVisitHistoryResponseSchema } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import { stampCardsQueryKey } from './use-stamp-cards';
import { VISIT_CONFIRMATION_POLL_MS, useVisitConfirmation } from './use-visit-confirmation';
import { visitHistoryQueryKey } from './use-visit-history';

// El `setTimeout` real, guardado antes de que `useFakeTimers` lo reemplace.
const realSetTimeout = globalThis.setTimeout;

afterEach(() => {
  vi.useRealTimers();
  server.events.removeAllListeners('request:start');
  localStorage.clear();
});

const merchant = { id: '00000000-0000-4000-8000-000000000010', name: 'Cafetería Andén' };

const visit = (n: number, voided = false) => ({
  visitId: `00000000-0000-4000-8000-00000000000${n}`,
  createdAt: '2026-12-12T15:00:00.000Z',
  businessDate: '2026-12-12',
  voided,
  merchant,
});

const page = (...items: ReturnType<typeof visit>[]) =>
  HttpResponse.json(customerVisitHistoryResponseSchema.parse({ items, nextCursor: null }));

function createSignedInWrapper() {
  const tab = createTab();
  tab.session.setAccessToken('token-cliente');
  tab.hint.set();
  return sessionWrapper(tab);
}

function useFakeClock() {
  vi.useFakeTimers({
    toFake: ['Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'],
  });
  vi.setSystemTime(new Date('2026-12-12T15:00:00.000Z'));
}

/** Deja correr el reloj falso y, después, las respuestas de MSW (que no dependen de ese reloj). */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  // La respuesta llega por MSW, en tiempo real, y TanStack Query la notifica con un `setTimeout(0)`
  // que sí es del reloj falso: hacen falta varias vueltas de los dos para que el hook la vea.
  for (let i = 0; i < 4; i += 1) {
    await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 15)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

/** Espera, avanzando el reloj falso de a poco, a que el hook vea la visita nueva. */
async function untilConfirmed(status: () => string) {
  await act(async () => {
    await vi.waitFor(() => expect(status()).toBe('confirmed'), { timeout: 3_000, interval: 50 });
  });
}

describe('useVisitConfirmation', () => {
  it('rn01 no confirma con la visita que ya estaba en la base y consulta cada 4 s', async () => {
    useFakeClock();
    const urls: string[] = [];
    server.use(
      http.get(apiUrl('/me/visits'), ({ request }) => {
        urls.push(new URL(request.url).search);
        return page(visit(1));
      }),
    );

    const { result } = renderHook(() => useVisitConfirmation({ enabled: true }), {
      wrapper: createSignedInWrapper(),
    });
    expect(result.current.status).toBe('checking');

    await advance(0);
    await advance(0);
    expect(result.current.status).toBe('waiting');
    expect(urls).toEqual(['?limit=1']);

    await advance(VISIT_CONFIRMATION_POLL_MS * 2);
    expect(urls).toHaveLength(3);
    expect(result.current.status).toBe('waiting');
    expect(result.current.visit).toBeNull();
  });

  it('rn01 confirma cuando la API devuelve una visita nueva, con su comercio, y deja de consultar', async () => {
    useFakeClock();
    const methods: string[] = [];
    server.events.on('request:start', ({ request }) => methods.push(request.method));
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page(visit(1)) : page(visit(2), visit(1));
      }),
    );

    const { result } = renderHook(() => useVisitConfirmation({ enabled: true }), {
      wrapper: createSignedInWrapper(),
    });
    await advance(0);
    await advance(0);
    expect(result.current.status).toBe('waiting');

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await untilConfirmed(() => result.current.status);
    expect(result.current.visit?.visitId).toBe(visit(2).visitId);
    expect(result.current.visit?.merchant.name).toBe('Cafetería Andén');

    const callsWhenConfirmed = calls;
    await advance(VISIT_CONFIRMATION_POLL_MS * 3);
    expect(calls).toBe(callsWhenConfirmed);
    // El cliente solo lee: no hay ningún pedido que sume un sello (RN-01).
    expect(methods.every((method) => method === 'GET')).toBe(true);
  });

  it('rn01 una visita anulada no confirma', async () => {
    useFakeClock();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page(visit(1)) : page(visit(2, true), visit(1));
      }),
    );

    const { result } = renderHook(() => useVisitConfirmation({ enabled: true }), {
      wrapper: createSignedInWrapper(),
    });
    await advance(0);
    await advance(0);
    await advance(VISIT_CONFIRMATION_POLL_MS * 2);

    expect(calls).toBeGreaterThan(1);
    expect(result.current.status).toBe('waiting');
  });

  it('sin visitas previas, la primera que aparece confirma', async () => {
    useFakeClock();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page() : page(visit(1));
      }),
    );

    const { result } = renderHook(() => useVisitConfirmation({ enabled: true }), {
      wrapper: createSignedInWrapper(),
    });
    await advance(0);
    await advance(0);
    expect(result.current.status).toBe('waiting');

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await untilConfirmed(() => result.current.status);
  });

  it('al confirmar vuelve a pedir el historial y los cartones', async () => {
    useFakeClock();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page(visit(1)) : page(visit(2), visit(1));
      }),
    );

    const { result } = renderHook(
      () => ({
        confirmation: useVisitConfirmation({ enabled: true }),
        queryClient: useQueryClient(),
      }),
      { wrapper: createSignedInWrapper() },
    );
    const invalidate = vi.spyOn(result.current.queryClient, 'invalidateQueries');
    await advance(0);
    await advance(0);
    expect(invalidate).not.toHaveBeenCalled();

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await untilConfirmed(() => result.current.confirmation.status);
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toContainEqual(visitHistoryQueryKey);
    expect(keys).toContainEqual(stampCardsQueryKey);
  });

  it('no hace pedidos cuando enabled es false', async () => {
    useFakeClock();
    const spy = vi.fn();
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        spy();
        return page(visit(1));
      }),
    );

    const { result } = renderHook(() => useVisitConfirmation({ enabled: false }), {
      wrapper: createSignedInWrapper(),
    });
    await advance(VISIT_CONFIRMATION_POLL_MS * 2);

    expect(spy).not.toHaveBeenCalled();
    expect(result.current.status).toBe('checking');
  });
});
