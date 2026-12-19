import { sessionResponseSchema } from '@cartio/shared';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { maxAttempts } from './retry';
import { createSession } from './session';
import { createTransport } from './transport';
import { createWakeNotice } from './wake-notice';

const url = new URL('/api/v1/prueba', location.origin).href;
const refreshUrl = new URL('/api/v1/auth/refresh', location.origin).href;

const instantSleep = () => Promise.resolve();

function setup(deps: Parameters<typeof createTransport>[0] = {}) {
  const sleep = vi.fn(instantSleep);
  const transport = createTransport({ sleep, random: () => 0.5, ...deps });
  return { transport, sleep };
}

const delays = (sleep: { mock: { calls: unknown[][] } }) => sleep.mock.calls.map(([ms]) => ms);

function respondWith(responses: (() => Response)[], method: 'get' | 'post' = 'get', target = url) {
  const handler = vi.fn(() =>
    responses[Math.min(handler.mock.calls.length - 1, responses.length - 1)]!(),
  );
  server.use(http[method](target, handler));
  return handler;
}

const unavailable =
  (headers: Record<string, string> = {}) =>
  () =>
    HttpResponse.html('', { status: 503, headers });

describe('transporte', () => {
  it('devuelve sin esperar una respuesta que no es transitoria, buena o mala', async () => {
    const handler = respondWith([() => problem(500, 'internal_error')]);
    const { transport, sleep } = setup();

    const response = await transport(url);

    expect(response.status).toBe(500);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('Retry-After en segundos manda sobre el backoff', async () => {
    respondWith([unavailable({ 'Retry-After': '3' }), unavailable(), () => HttpResponse.json({})]);
    const { transport, sleep } = setup();

    await transport(url);

    expect(delays(sleep)).toEqual([3000, 2000]);
  });

  it('un POST de stream puede hacer un solo intento para no duplicar consultas', async () => {
    const handler = respondWith([unavailable(), () => HttpResponse.json({})], 'post');
    const { transport, sleep } = setup();

    const response = await transport.singleAttempt(url, { method: 'POST' });

    expect(response.status).toBe(503);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('un Retry-After que no entra en los 90 s termina sin esperarlo', async () => {
    const handler = respondWith([unavailable({ 'Retry-After': '120' })]);
    const { transport, sleep } = setup();

    await expect(transport(url)).rejects.toMatchObject({ status: 503, code: 'server_waking' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it('corta cuando el tiempo total ya no alcanza, aunque queden intentos', async () => {
    let clock = 0;
    const handler = respondWith([unavailable()]);
    // Cada espera hace avanzar el reloj lo que dura, y la respuesta tarda 11 s más.
    const sleep = vi.fn((ms: number) => {
      clock += ms + 11_000;
      return Promise.resolve();
    });
    const { transport } = setup({ sleep, now: () => clock });

    await expect(transport(url)).rejects.toMatchObject({ code: 'server_waking' });

    // A los 85 s, otra espera de 15 s pasaría los 90 s.
    expect(delays(sleep)).toEqual([1000, 2000, 4000, 8000, 15_000]);
    expect(handler).toHaveBeenCalledTimes(6);
  });

  it('un corte de red que no se recupera da network_error', async () => {
    const handler = respondWith([() => HttpResponse.error()]);
    const { transport } = setup();

    await expect(transport(url)).rejects.toMatchObject({ status: 0, code: 'network_error' });
    expect(handler).toHaveBeenCalledTimes(maxAttempts);
  });

  it('con una señal ya cancelada no sale ningún pedido', async () => {
    const handler = respondWith([() => HttpResponse.json({})]);
    const { transport } = setup();

    await expect(transport(url, { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('avisa el comienzo del pedido y su fin', async () => {
    const finish = vi.fn();
    const wakeNotice = { start: vi.fn(() => finish) };
    respondWith([() => problem(404, 'not_found')]);
    const { transport } = setup({ wakeNotice });

    await transport(url);

    expect(wakeNotice.start).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('avisa el fin del pedido también si se cancela', async () => {
    const finish = vi.fn();
    const wakeNotice = { start: vi.fn(() => finish) };
    const { transport } = setup({ wakeNotice });

    await expect(transport(url, { signal: AbortSignal.abort() })).rejects.toMatchObject({
      name: 'AbortError',
    });

    expect(wakeNotice.start).toHaveBeenCalledTimes(1);
    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('avisa el fin del pedido también si la red no se recupera', async () => {
    const finish = vi.fn();
    const wakeNotice = { start: vi.fn(() => finish) };
    respondWith([() => HttpResponse.error()]);
    const { transport } = setup({ wakeNotice });

    await expect(transport(url)).rejects.toMatchObject({ code: 'network_error' });

    expect(finish).toHaveBeenCalledTimes(1);
  });

  it('rnf10 el aviso sigue visible mientras se espera entre reintentos', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const wakeNotice = createWakeNotice();
      respondWith([unavailable(), () => HttpResponse.json({})]);
      const backoff = Promise.withResolvers<void>();
      const waiting = Promise.withResolvers<void>();
      const sleep = vi.fn(() => {
        waiting.resolve();
        return backoff.promise;
      });
      const { transport } = setup({ wakeNotice, sleep });

      const pending = transport(url);
      await waiting.promise;
      expect(wakeNotice.isVisible()).toBe(false);
      await vi.advanceTimersByTimeAsync(3000);
      expect(wakeNotice.isVisible()).toBe(true);

      backoff.resolve();
      await pending;
      expect(wakeNotice.isVisible()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('un solo aviso cubre todos los reintentos del mismo pedido', async () => {
    const wakeNotice = { start: vi.fn(() => vi.fn()) };
    respondWith([unavailable(), unavailable(), () => HttpResponse.json({})]);
    const { transport } = setup({ wakeNotice });

    await transport(url);

    expect(wakeNotice.start).toHaveBeenCalledTimes(1);
  });
});

describe('refresh de la sesión con reintentos', () => {
  it('sobrevive al 502 del arranque en frío antes de pedir el token', async () => {
    const handler = respondWith(
      [
        () => HttpResponse.html('<h1>Bad Gateway</h1>', { status: 502 }),
        unavailable(),
        () => HttpResponse.json(sessionResponseSchema.parse({ accessToken: 'nuevo' })),
      ],
      'post',
      refreshUrl,
    );
    const { transport } = setup();
    const session = createSession({ fetch: transport });

    await session.refreshSession();

    expect(session.getAccessToken()).toBe('nuevo');
    expect(handler).toHaveBeenCalledTimes(3);
  });

  it('si el servidor no despierta, la sesión no se da por vencida', async () => {
    server.use(http.post(refreshUrl, unavailable()));
    const { transport } = setup();
    const session = createSession({ fetch: transport });
    session.setAccessToken('viejo');
    const expired = vi.fn();
    session.onSessionExpired(expired);

    await expect(session.refreshSession()).rejects.toMatchObject({ code: 'server_waking' });

    expect(session.getAccessToken()).toBe('viejo');
    expect(expired).not.toHaveBeenCalled();
  });
});
