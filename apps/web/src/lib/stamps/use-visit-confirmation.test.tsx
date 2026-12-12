import { customerVisitHistoryResponseSchema } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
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

const NOW = new Date('2026-12-12T15:00:00.000Z');
/** El QR de la pantalla se emitió "ahora": lo anterior es historial, lo posterior confirma. */
const SINCE = NOW.getTime();

const merchant = { id: '00000000-0000-4000-8000-000000000010', name: 'Cafetería Andén' };

const visit = (n: number, createdAt: string, voided = false) => ({
  visitId: `00000000-0000-4000-8000-00000000000${n}`,
  createdAt,
  businessDate: createdAt.slice(0, 10),
  voided,
  merchant,
});

const OLD = visit(1, '2026-12-11T12:00:00.000Z');
const NEW = visit(2, '2026-12-12T15:00:05.000Z');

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
  vi.setSystemTime(NOW);
}

/** Deja correr el reloj falso y, después, las respuestas de MSW (que no dependen de ese reloj). */
async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  for (let i = 0; i < 4; i += 1) {
    await act(() => new Promise<void>((resolve) => realSetTimeout(resolve, 15)));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
  }
}

/** Espera, avanzando el reloj falso de a poco, a que se cumpla la condición. */
async function until(check: () => void) {
  await act(async () => {
    await vi.waitFor(check, { timeout: 3_000, interval: 50 });
  });
}

const render = (since: number | null = SINCE) =>
  renderHook(() => useVisitConfirmation({ since }), { wrapper: createSignedInWrapper() });

describe('useVisitConfirmation', () => {
  it('rn01 no confirma con una visita anterior al QR y consulta cada 4 s', async () => {
    useFakeClock();
    const urls: string[] = [];
    server.use(
      http.get(apiUrl('/me/visits'), ({ request }) => {
        urls.push(new URL(request.url).search);
        return page(OLD);
      }),
    );

    const { result } = render();
    await until(() => expect(urls).toEqual(['?limit=1']));

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(urls).toHaveLength(2));
    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(urls).toHaveLength(3));
    expect(result.current.visit).toBeNull();
  });

  it('rn01 confirma con una visita posterior al QR, solo leyendo, y deja de consultar', async () => {
    useFakeClock();
    const methods: string[] = [];
    server.events.on('request:start', ({ request }) => methods.push(request.method));
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page(OLD) : page(NEW, OLD);
      }),
    );

    const { result } = render();
    await until(() => expect(calls).toBe(1));
    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(result.current.visit?.visitId).toBe(NEW.visitId));
    expect(result.current.visit?.merchant.name).toBe('Cafetería Andén');

    const callsWhenConfirmed = calls;
    await advance(VISIT_CONFIRMATION_POLL_MS * 3);
    expect(calls).toBe(callsWhenConfirmed);
    // El cliente solo lee: no hay ningún pedido que sume un sello (RN-01).
    expect(methods.every((method) => method === 'GET')).toBe(true);
  });

  it('confirma aunque la primera respuesta ya traiga la visita (consulta lenta)', async () => {
    useFakeClock();
    server.use(http.get(apiUrl('/me/visits'), () => page(NEW, OLD)));

    const { result } = render();

    await until(() => expect(result.current.visit?.visitId).toBe(NEW.visitId));
  });

  it('confirma aunque la primera consulta falle, y mientras tanto avisa del fallo', async () => {
    useFakeClock();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? problem(500, 'internal_error') : page(NEW, OLD);
      }),
    );

    const { result } = render();
    await until(() => expect(result.current.failed).toBe(true));
    expect(result.current.visit).toBeNull();

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(result.current.visit?.visitId).toBe(NEW.visitId));
    expect(result.current.failed).toBe(false);
  });

  it('rn25 una visita anulada no confirma', async () => {
    useFakeClock();
    const voided = visit(2, '2026-12-12T15:00:05.000Z', true);
    const valid = visit(3, '2026-12-12T15:00:09.000Z');
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        if (calls === 1) return page(OLD);
        return calls === 2 ? page(voided, OLD) : page(valid, voided);
      }),
    );

    const { result } = render();
    await until(() => expect(calls).toBe(1));
    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(calls).toBe(2));
    await advance(VISIT_CONFIRMATION_POLL_MS);

    // Confirma con la válida: si la anulada hubiera confirmado, el hook se habría quedado con ella.
    await until(() => expect(result.current.visit?.visitId).toBe(valid.visitId));
  });

  it('al confirmar vuelve a pedir el historial y los cartones', async () => {
    useFakeClock();
    let calls = 0;
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        calls += 1;
        return calls === 1 ? page(OLD) : page(NEW, OLD);
      }),
    );

    const { result } = renderHook(
      () => ({
        confirmation: useVisitConfirmation({ since: SINCE }),
        queryClient: useQueryClient(),
      }),
      { wrapper: createSignedInWrapper() },
    );
    const invalidate = vi.spyOn(result.current.queryClient, 'invalidateQueries');
    await until(() => expect(calls).toBe(1));
    expect(invalidate).not.toHaveBeenCalled();

    await advance(VISIT_CONFIRMATION_POLL_MS);
    await until(() => expect(result.current.confirmation.visit).not.toBeNull());
    const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
    expect(keys).toContainEqual(visitHistoryQueryKey);
    expect(keys).toContainEqual(stampCardsQueryKey);
  });

  it('sin QR emitido todavía no consulta', async () => {
    useFakeClock();
    const spy = vi.fn();
    server.use(
      http.get(apiUrl('/me/visits'), () => {
        spy();
        return page(NEW);
      }),
    );

    const { result } = render(null);
    await advance(VISIT_CONFIRMATION_POLL_MS * 2);

    expect(spy).not.toHaveBeenCalled();
    expect(result.current.visit).toBeNull();
  });
});
