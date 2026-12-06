import { sessionResponseSchema } from '@cartio/shared';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { createSession } from './session';

const refreshUrl = new URL('/api/v1/auth/refresh', location.origin).href;

const sessionResponse = (accessToken: string) =>
  HttpResponse.json(sessionResponseSchema.parse({ accessToken }));

/** Handler de refresh que no responde hasta que el test lo libera. */
function heldRefresh(respond: () => Response) {
  const gate = Promise.withResolvers<void>();
  const handler = vi.fn(async () => {
    await gate.promise;
    return respond();
  });
  server.use(http.post(refreshUrl, handler));
  return { handler, release: () => gate.resolve() };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sesión en memoria', () => {
  it('guarda el token, avisa los cambios y deja de avisar al desuscribirse', () => {
    const session = createSession();
    const listener = vi.fn();
    const unsubscribe = session.subscribe(listener);

    session.setAccessToken('uno');
    expect(session.getAccessToken()).toBe('uno');
    session.clearSession();
    expect(session.getAccessToken()).toBeNull();
    unsubscribe();
    session.setAccessToken('dos');

    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('cerrar la sesión no avisa que venció', () => {
    const session = createSession();
    const expired = vi.fn();
    session.onSessionExpired(expired);

    session.setAccessToken('uno');
    session.clearSession();

    expect(expired).not.toHaveBeenCalled();
  });
});

describe('refreshSession', () => {
  it('pide el refresh con la cookie del mismo origen y guarda el token', async () => {
    const fetchSpy = vi.fn<typeof fetch>((input, init) => globalThis.fetch(input, init));
    server.use(http.post(refreshUrl, () => sessionResponse('nuevo')));
    const session = createSession({ fetch: fetchSpy });

    await session.refreshSession();

    expect(session.getAccessToken()).toBe('nuevo');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/auth/refresh',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin', cache: 'no-store' }),
    );
  });

  it('las llamadas simultáneas comparten un solo pedido y la siguiente hace otro', async () => {
    const { handler, release } = heldRefresh(() => sessionResponse('nuevo'));
    const session = createSession();

    const both = Promise.all([session.refreshSession(), session.refreshSession()]);
    release();
    await both;
    expect(handler).toHaveBeenCalledTimes(1);

    await session.refreshSession();
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('entre pestañas espera el turno con Web Locks', async () => {
    const names: string[] = [];
    let queue: Promise<unknown> = Promise.resolve();
    vi.stubGlobal('navigator', {
      locks: {
        request(name: string, callback: () => Promise<void>) {
          names.push(name);
          const turn = queue.then(callback);
          queue = turn.catch(() => undefined);
          return turn;
        },
      },
    });
    const events: string[] = [];
    const gate = Promise.withResolvers<void>();
    let calls = 0;
    server.use(
      http.post(refreshUrl, async () => {
        const call = ++calls;
        events.push(`empieza ${call}`);
        if (call === 1) await gate.promise;
        events.push(`termina ${call}`);
        return sessionResponse(`token-${call}`);
      }),
    );
    const firstTab = createSession();
    const secondTab = createSession();

    const both = Promise.all([firstTab.refreshSession(), secondTab.refreshSession()]);
    // Las dos pestañas ya pidieron el candado, y la segunda no puede empezar hasta que la primera suelte.
    await vi.waitFor(() => expect(names).toHaveLength(2));
    await vi.waitFor(() => expect(events).toContain('empieza 1'));
    expect(events).toEqual(['empieza 1']);
    gate.resolve();
    await both;

    expect(events).toEqual(['empieza 1', 'termina 1', 'empieza 2', 'termina 2']);
    expect(names).toEqual(['cartio-refresh', 'cartio-refresh']);
    expect(secondTab.getAccessToken()).toBe('token-2');
  });

  it('con un 401 borra el token y avisa que la sesión venció', async () => {
    server.use(http.post(refreshUrl, () => problem(401, 'unauthenticated', { requestId: 'r-1' })));
    const session = createSession();
    session.setAccessToken('viejo');
    const expired = vi.fn();
    session.onSessionExpired(expired);

    await expect(session.refreshSession()).rejects.toMatchObject({
      status: 401,
      code: 'unauthenticated',
      requestId: 'r-1',
    });
    expect(session.getAccessToken()).toBeNull();
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['un 503', () => problem(503, 'service_unavailable'), 503, 'service_unavailable'],
    ['la red caída', () => HttpResponse.error(), 0, 'network_error'],
    ['una respuesta ilegible', () => HttpResponse.json({}), 200, 'invalid_response'],
  ])('con %s conserva el token y no da la sesión por vencida', async (_, respond, status, code) => {
    server.use(http.post(refreshUrl, respond));
    const session = createSession();
    session.setAccessToken('viejo');
    const expired = vi.fn();
    session.onSessionExpired(expired);

    await expect(session.refreshSession()).rejects.toMatchObject({ status, code });

    expect(session.getAccessToken()).toBe('viejo');
    expect(expired).not.toHaveBeenCalled();
  });

  it('no revive una sesión que se cerró mientras renovaba', async () => {
    const { handler, release } = heldRefresh(() => sessionResponse('nuevo'));
    const session = createSession();
    session.setAccessToken('viejo');

    const refreshing = session.refreshSession();
    await vi.waitFor(() => expect(handler).toHaveBeenCalled());
    session.clearSession();
    release();

    await expect(refreshing).rejects.toMatchObject({ code: 'unauthenticated' });
    expect(session.getAccessToken()).toBeNull();
  });

  it('un 401 atrasado no borra el login que llegó mientras renovaba', async () => {
    const { handler, release } = heldRefresh(() => problem(401, 'unauthenticated'));
    const session = createSession();
    const expired = vi.fn();
    session.onSessionExpired(expired);

    const refreshing = session.refreshSession();
    await vi.waitFor(() => expect(handler).toHaveBeenCalled());
    session.setAccessToken('del-login');
    release();

    await refreshing;
    expect(session.getAccessToken()).toBe('del-login');
    expect(expired).not.toHaveBeenCalled();
  });
});
