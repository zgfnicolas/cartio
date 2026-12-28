import { act, renderHook, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  heldPost,
  sessionResponse,
  sessionWrapper,
  type Tab,
} from '../../../test/session';
import { useOptionalSession, useSession } from './session-provider';

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function renderSession(tab: Tab = createTab(), options = {}) {
  return { tab, ...renderHook(() => useSession(), { wrapper: sessionWrapper(tab, options) }) };
}

/** Handler espía de refresh, para probar que no sale. Si saliera, respondería 500. */
function spyRefresh() {
  const handler = vi.fn(() => problem(500, 'internal_error'));
  server.use(http.post(apiUrl('/auth/refresh'), handler));
  return handler;
}

/** Una pestaña con la sesión abierta: token en memoria y la marca puesta. */
function signedInTab(): Tab {
  const tab = createTab();
  tab.session.setAccessToken('token-actual');
  tab.hint.set();
  return tab;
}

describe('arranque', () => {
  it('sin la marca no pide refresh y queda como visitante', async () => {
    const refresh = spyRefresh();
    const { result } = renderSession();

    expect(result.current.status).toBe('checking');
    await waitFor(() => expect(result.current.status).toBe('visitor'));
    expect(refresh).not.toHaveBeenCalled();
  });

  it('con la marca y un refresh 200 pasa de checking a authenticated', async () => {
    // Recargar la página: una sesión nueva, sin token, con la marca de un login anterior.
    const tab = createTab();
    tab.hint.set();
    const { handler, release } = heldPost('/auth/refresh', () => sessionResponse('repuesto'));

    const { result } = renderSession(tab);
    await waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    expect(result.current.status).toBe('checking');
    release();

    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    expect(tab.session.getAccessToken()).toBe('repuesto');
  });

  it('con la marca y un refresh 401 queda como visitante y borra la marca', async () => {
    const tab = createTab();
    tab.hint.set();
    server.use(http.post(apiUrl('/auth/refresh'), () => problem(401, 'unauthenticated')));

    const { result } = renderSession(tab);

    await waitFor(() => expect(result.current.status).toBe('visitor'));
    expect(tab.hint.has()).toBe(false);
  });

  it('si el refresh falla por la red queda como visitante pero conserva la marca para reintentar', async () => {
    const tab = createTab();
    tab.hint.set();
    server.use(http.post(apiUrl('/auth/refresh'), () => HttpResponse.error()));

    const { result } = renderSession(tab);

    await waitFor(() => expect(result.current.status).toBe('visitor'));
    expect(tab.hint.has()).toBe(true);
  });

  it('en Strict Mode el refresh sale una sola vez', async () => {
    const tab = createTab();
    tab.hint.set();
    const handler = vi.fn(() => sessionResponse('repuesto'));
    server.use(http.post(apiUrl('/auth/refresh'), handler));

    const { result } = renderSession(tab, { strict: true });

    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('con un token ya en memoria no pide refresh', async () => {
    const tab = signedInTab();
    // Sobre la sesión, no sobre la red: el arranque lo llamaría en el mismo render.
    const refresh = vi.spyOn(tab.session, 'refreshSession');
    const { result } = renderSession(tab);

    expect(result.current.status).toBe('authenticated');
    await act(() => Promise.resolve());
    expect(result.current.status).toBe('authenticated');
    expect(refresh).not.toHaveBeenCalled();
  });
});

describe('sesión vencida', () => {
  it('un pedido con auth cuyo refresh da 401 deja como visitante, borra la marca y la caché', async () => {
    server.use(
      http.get(apiUrl('/privado'), () => problem(401, 'unauthenticated')),
      http.post(apiUrl('/auth/refresh'), () => problem(401, 'unauthenticated')),
    );
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    await act(async () => {
      await expect(tab.client.get('/privado', { auth: true })).rejects.toMatchObject({
        status: 401,
      });
    });

    expect(result.current.status).toBe('visitor');
    expect(tab.hint.has()).toBe(false);
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
  });
});

describe('login', () => {
  it('guarda el token y la marca, y avisa a las otras pestañas', async () => {
    let body: unknown;
    server.use(
      http.post(apiUrl('/auth/login'), async ({ request }) => {
        body = await request.json();
        return sessionResponse('nuevo');
      }),
    );
    const { tab, result } = renderSession();
    await waitFor(() => expect(result.current.status).toBe('visitor'));
    // Lo que haya quedado de una sesión anterior (otro usuario, una que venció).
    tab.queryClient.setQueryData(['me'], { name: 'Cuenta anterior' });

    await act(() => result.current.login({ email: ' Ana@Example.com ', password: 'secreta-123' }));

    expect(body).toEqual({ email: 'ana@example.com', password: 'secreta-123' });
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    expect(result.current.status).toBe('authenticated');
    expect(tab.session.getAccessToken()).toBe('nuevo');
    expect(tab.hint.has()).toBe(true);
    expect(tab.posted).toEqual(['login']);
  });

  it('pide el login con el candado del refresh, para no cruzarse con otra pestaña', async () => {
    const names: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request(name: string, callback: () => Promise<void>) {
          names.push(name);
          return callback();
        },
      },
    });
    server.use(http.post(apiUrl('/auth/login'), () => sessionResponse('nuevo')));
    const { tab, result } = renderSession();
    await waitFor(() => expect(result.current.status).toBe('visitor'));

    await act(() => result.current.login({ email: 'ana@example.com', password: 'secreta-123' }));

    expect(names).toEqual(['cartio-refresh']);
    expect(tab.session.getAccessToken()).toBe('nuevo');
    expect(tab.posted).toEqual(['login']);
  });

  it('con credenciales inválidas rechaza y no deja rastro', async () => {
    server.use(http.post(apiUrl('/auth/login'), () => problem(401, 'invalid_credentials')));
    const { tab, result } = renderSession();
    await waitFor(() => expect(result.current.status).toBe('visitor'));

    await act(async () => {
      await expect(
        result.current.login({ email: 'ana@example.com', password: 'mala' }),
      ).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' });
    });

    expect(result.current.status).toBe('visitor');
    expect(tab.hint.has()).toBe(false);
    expect(tab.posted).toEqual([]);
  });
});

describe('demoLogin (#290)', () => {
  it('cambia de sesión con Web Locks, limpia la caché previa y avisa a las otras pestañas', async () => {
    const names: string[] = [];
    vi.stubGlobal('navigator', {
      locks: {
        request(name: string, callback: () => Promise<void>) {
          names.push(name);
          return callback();
        },
      },
    });
    let body: unknown;
    server.use(
      http.post(apiUrl('/auth/demo-login'), async ({ request }) => {
        body = await request.json();
        return sessionResponse('jwt-duenio');
      }),
    );
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    await act(() => result.current.demoLogin({ role: 'owner' }));

    expect(body).toEqual({ role: 'owner' });
    expect(names).toEqual(['cartio-refresh']);
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    expect(result.current.status).toBe('authenticated');
    expect(tab.session.getAccessToken()).toBe('jwt-duenio');
    expect(tab.hint.has()).toBe(true);
    expect(tab.posted).toEqual(['login']);
  });

  it('si falla demoLogin conserva intacta la sesión previa y la caché', async () => {
    server.use(
      http.post(apiUrl('/auth/demo-login'), () => problem(503, 'demo_account_unavailable')),
    );
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    await act(async () => {
      await expect(result.current.demoLogin({ role: 'staff' })).rejects.toMatchObject({
        status: 503,
        code: 'demo_account_unavailable',
      });
    });

    expect(result.current.status).toBe('authenticated');
    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.hint.has()).toBe(true);
    expect(tab.queryClient.getQueryData(['me'])).toEqual({ name: 'Ana' });
    expect(tab.posted).toEqual([]);
  });
});

describe('logout', () => {
  it.each([
    ['204', () => new HttpResponse(null, { status: 204 })],
    ['401 (la sesión ya no existía)', () => problem(401, 'unauthenticated')],
  ])('con %s borra el token, la marca y la caché, y avisa', async (_, respond) => {
    server.use(http.post(apiUrl('/auth/logout'), respond));
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    await act(() => result.current.logout());

    expect(result.current.status).toBe('visitor');
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.hint.has()).toBe(false);
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    expect(tab.posted).toEqual(['logout']);
  });

  it('con un 503 no borra nada y devuelve el error', async () => {
    server.use(http.post(apiUrl('/auth/logout'), () => problem(503, 'service_unavailable')));
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    await act(async () => {
      await expect(result.current.logout()).rejects.toMatchObject({
        status: 503,
        code: 'service_unavailable',
      });
    });

    expect(result.current.status).toBe('authenticated');
    expect(tab.session.getAccessToken()).toBe('token-actual');
    expect(tab.hint.has()).toBe(true);
    expect(tab.queryClient.getQueryData(['me'])).toEqual({ name: 'Ana' });
    expect(tab.posted).toEqual([]);
  });
});

describe('otras pestañas', () => {
  it('un logout de otra pestaña cierra la sesión de esta y limpia la caché', async () => {
    const { tab, result } = renderSession(signedInTab());
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    act(() => tab.receive('logout'));

    await waitFor(() => expect(result.current.status).toBe('visitor'));
    expect(tab.session.getAccessToken()).toBeNull();
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    // No lo reenvía: las pestañas no se pasarían el aviso sin fin.
    expect(tab.posted).toEqual([]);
  });

  it('un login de otra pestaña repone la sesión con un refresh', async () => {
    server.use(http.post(apiUrl('/auth/refresh'), () => sessionResponse('de-la-otra')));
    const { tab, result } = renderSession();
    await waitFor(() => expect(result.current.status).toBe('visitor'));

    act(() => tab.receive('login'));

    await waitFor(() => expect(result.current.status).toBe('authenticated'));
    expect(tab.session.getAccessToken()).toBe('de-la-otra');
  });

  it('un login de otra pestaña con otro usuario renueva el token y descarta la caché anterior', async () => {
    const otherUser = fakeAccessToken('usuario-2');
    const { handler, release } = heldPost('/auth/refresh', () => sessionResponse(otherUser));
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('usuario-1'));
    tab.hint.set();
    const { result } = renderSession(tab);
    tab.queryClient.setQueryData(['me'], { name: 'Usuario anterior' });

    act(() => tab.receive('login'));
    await waitFor(() => expect(handler).toHaveBeenCalledTimes(1));
    // Mientras renueva sigue con sesión: RequireSession no la manda al login.
    expect(result.current.status).toBe('authenticated');
    expect(tab.queryClient.getQueryData(['me'])).toEqual({ name: 'Usuario anterior' });
    await act(async () => {
      release();
      await waitFor(() => expect(tab.session.getAccessToken()).toBe(otherUser));
    });

    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
    expect(result.current.status).toBe('authenticated');
  });

  it('si no puede leer el usuario del token nuevo, descarta la caché por las dudas', async () => {
    server.use(http.post(apiUrl('/auth/refresh'), () => sessionResponse('token-ilegible')));
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('usuario-1'));
    renderSession(tab);
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    act(() => tab.receive('login'));

    await waitFor(() => expect(tab.session.getAccessToken()).toBe('token-ilegible'));
    expect(tab.queryClient.getQueryData(['me'])).toBeUndefined();
  });

  it('un refresh del mismo usuario conserva la caché', async () => {
    server.use(
      http.post(apiUrl('/auth/refresh'), () =>
        sessionResponse(fakeAccessToken('usuario-1', 'rotado')),
      ),
    );
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('usuario-1'));
    renderSession(tab);
    tab.queryClient.setQueryData(['me'], { name: 'Ana' });

    act(() => tab.receive('login'));

    await waitFor(() =>
      expect(tab.session.getAccessToken()).toBe(fakeAccessToken('usuario-1', 'rotado')),
    );
    expect(tab.queryClient.getQueryData(['me'])).toEqual({ name: 'Ana' });
  });
});

describe('useSession', () => {
  it('fuera del provider falla con un mensaje claro', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useSession())).toThrow(/SessionProvider/);
  });

  it('useOptionalSession devuelve null fuera del provider y no expone client dentro', () => {
    const outside = renderHook(() => useOptionalSession());
    expect(outside.result.current).toBeNull();

    const inside = renderHook(() => useOptionalSession(), { wrapper: sessionWrapper(createTab()) });
    expect(inside.result.current).not.toBeNull();
    expect(inside.result.current).not.toHaveProperty('client');
    expect(Object.keys(inside.result.current ?? {}).sort()).toEqual([
      'clearLocalSession',
      'demoLogin',
      'login',
      'logout',
      'status',
    ]);
  });
});
