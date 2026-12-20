import { act, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@/lib/api/client';

import { server } from '../../test/msw-server';
import { ServerWakeNotice } from './server-wake-notice';

const text = 'Estamos despertando el servidor… Puede tardar cerca de un minuto.';
const url = (path: string) => new URL(`/api/v1${path}`, location.origin).href;

/** Un handler que no contesta hasta que el test lo libera. */
function heldRequest(path: string) {
  const gate = Promise.withResolvers<void>();
  server.use(
    http.get(url(path), async () => {
      await gate.promise;
      return HttpResponse.json({});
    }),
  );
  return gate;
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('ServerWakeNotice (RNF-10)', () => {
  it('sin pedidos lentos, la región de estado está vacía', () => {
    render(<ServerWakeNotice />);

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-live')).toBe('polite');
    expect(status.textContent).toBe('');
  });

  it('rnf10 aparece a los 3 s del pedido y no antes, y se va cuando termina', async () => {
    const gate = heldRequest('/lento');
    render(<ServerWakeNotice />);
    const status = screen.getByRole('status');

    const pending = createApiClient().get('/lento');
    await advance(2900);
    expect(status.textContent).toBe('');
    await advance(100);
    expect(status.textContent).toBe(text);

    await act(async () => {
      gate.resolve();
      await pending;
    });
    expect(status.textContent).toBe('');
  });

  it('rnf10 con dos pedidos lentos se va recién cuando terminan los dos', async () => {
    const first = heldRequest('/uno');
    const second = heldRequest('/dos');
    render(<ServerWakeNotice />);
    const status = screen.getByRole('status');
    const client = createApiClient();

    const pendingFirst = client.get('/uno');
    const pendingSecond = client.get('/dos');
    await advance(3000);
    expect(status.textContent).toBe(text);

    await act(async () => {
      first.resolve();
      await pendingFirst;
    });
    expect(status.textContent).toBe(text);

    await act(async () => {
      second.resolve();
      await pendingSecond;
    });
    expect(status.textContent).toBe('');
  });

  it('un pedido rápido no lo muestra', async () => {
    server.use(http.get(url('/rapido'), () => HttpResponse.json({})));
    render(<ServerWakeNotice />);

    await act(() => createApiClient().get('/rapido'));
    await advance(5000);

    expect(screen.getByRole('status').textContent).toBe('');
  });
});
