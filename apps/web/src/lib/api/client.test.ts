import { loginRequestSchema, profileResponseSchema, sessionResponseSchema } from '@cartio/shared';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { createApiClient } from './client';
import { createSession } from './session';

const url = (path: string) => new URL(`/api/v1${path}`, location.origin).href;

const profile = profileResponseSchema.parse({
  id: '6f1a2c3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'customer',
  emailVerified: true,
  photoUrl: null,
});

const sessionResponse = (accessToken: string) =>
  HttpResponse.json(sessionResponseSchema.parse({ accessToken }));

const credentials = { email: 'ana@example.com', password: 'clave-de-prueba' };

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

function setup(token?: string) {
  const session = createSession();
  if (token) session.setAccessToken(token);
  const expired = vi.fn();
  session.onSessionExpired(expired);
  const fetchSpy = vi.fn<typeof fetch>((input, init) => globalThis.fetch(input, init));
  const client = createApiClient({ session, fetch: fetchSpy });
  return { client, session, expired, fetchSpy };
}

/** `/me` que solo acepta el token indicado; cuenta los pedidos que rechazó. */
function protectedProfile(validToken: string) {
  const seen = { rejected: 0, authorizations: [] as (string | null)[] };
  server.use(
    http.get(url('/me'), ({ request }) => {
      const authorization = request.headers.get('Authorization');
      seen.authorizations.push(authorization);
      if (authorization === `Bearer ${validToken}`) return HttpResponse.json(profile);
      seen.rejected += 1;
      return problem(401, 'unauthenticated');
    }),
  );
  return seen;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('pedidos', () => {
  it('valida el body, manda los headers y tipa la respuesta', async () => {
    let received: { headers: Headers; body: unknown } | undefined;
    server.use(
      http.post(url('/auth/login'), async ({ request }) => {
        received = { headers: request.headers, body: await request.json() };
        return sessionResponse('nuevo');
      }),
    );
    const { client, fetchSpy } = setup('viejo');

    const result = await client.post('/auth/login', {
      request: loginRequestSchema,
      response: sessionResponseSchema,
      body: { ...credentials, email: ' Ana@Example.com ' },
    });

    expectTypeOf(result).toEqualTypeOf<{ accessToken: string }>();
    expect(result).toEqual({ accessToken: 'nuevo' });
    // Sale lo que devolvió el esquema, con el email ya normalizado.
    expect(received?.body).toEqual(credentials);
    expect(received?.headers.get('Content-Type')).toBe('application/json');
    expect(received?.headers.get('Accept')).toBe('application/json, application/problem+json');
    expect(received?.headers.get('Authorization')).toBeNull();
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/auth/login',
      expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }),
    );
  });

  it('el tipo del body sale del esquema de request', () => {
    const { client } = setup();

    // Nunca se ejecutan: los revisa `npm run typecheck`.
    const wrongCalls = [
      () =>
        // @ts-expect-error falta password
        client.post('/auth/login', { request: loginRequestSchema, body: { email: 'a@b.com' } }),
      // @ts-expect-error con esquema de request, el body es obligatorio
      () => client.post('/auth/login', { request: loginRequestSchema }),
    ];

    expect(wrongCalls).toHaveLength(2);
  });

  it('con auth manda el token y sin body no declara Content-Type', async () => {
    let headers: Headers | undefined;
    server.use(
      http.get(url('/me'), ({ request }) => {
        headers = request.headers;
        return HttpResponse.json(profile);
      }),
    );
    const { client } = setup('vigente');

    await expect(
      client.get('/me', { response: profileResponseSchema, auth: true }),
    ).resolves.toEqual(profile);

    expect(headers?.get('Authorization')).toBe('Bearer vigente');
    expect(headers?.get('Content-Type')).toBeNull();
  });

  it.each(['put', 'patch', 'delete'] as const)('%s usa su método', async (verb) => {
    let method: string | undefined;
    server.use(
      http.all(url('/me'), ({ request }) => {
        method = request.method;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await setup().client[verb]('/me');

    expect(method).toBe(verb.toUpperCase());
  });

  it('un body inválido no sale a la red', async () => {
    const { client, fetchSpy } = setup();

    await expect(
      client.post('/auth/login', {
        request: loginRequestSchema,
        body: { email: 'no-es-un-email', password: '' },
      }),
    ).rejects.toMatchObject({ status: 400, code: 'validation_failed' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('un 204 no tiene cuerpo', async () => {
    server.use(http.post(url('/auth/logout'), () => new HttpResponse(null, { status: 204 })));

    await expect(setup().client.post('/auth/logout')).resolves.toBeUndefined();
  });

  it.each([
    ['otro formato', () => HttpResponse.json({ ...profile, email: 42 })],
    ['HTML', () => HttpResponse.html('<h1>ana@example.com</h1>')],
  ])('una respuesta con %s da invalid_response sin loguear datos', async (_, respond) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    server.use(http.get(url('/me'), respond));

    await expect(
      setup().client.get('/me?q=secreto', { response: profileResponseSchema }),
    ).rejects.toMatchObject({ status: 200, code: 'invalid_response' });

    expect(log).toHaveBeenCalledWith(
      'api.invalid_response',
      expect.objectContaining({ method: 'GET', path: '/me', status: 200 }),
    );
    const logged = JSON.stringify(log.mock.calls);
    expect(logged).not.toContain('ana@example.com');
    expect(logged).not.toContain('secreto');
  });

  it('un error de la API llega como ApiError', async () => {
    server.use(http.get(url('/me'), () => problem(403, 'forbidden', { requestId: 'r-9' })));

    await expect(setup().client.get('/me')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      code: 'forbidden',
      requestId: 'r-9',
    });
  });

  it('la red caída da network_error', async () => {
    server.use(http.get(url('/me'), () => HttpResponse.error()));

    await expect(setup().client.get('/me')).rejects.toMatchObject({
      status: 0,
      code: 'network_error',
    });
  });

  it('cancelar el pedido no se convierte en un ApiError', async () => {
    const arrived = vi.fn();
    server.use(
      http.get(url('/me'), async () => {
        arrived();
        await new Promise(() => undefined);
        return new HttpResponse(null);
      }),
    );
    const controller = new AbortController();

    const pending = setup().client.get('/me', { signal: controller.signal });
    await vi.waitFor(() => expect(arrived).toHaveBeenCalled());
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('401 y refresh', () => {
  it('dos 401 simultáneos comparten un refresh y se reintentan con el token nuevo', async () => {
    const seen = protectedProfile('nuevo');
    const gate = Promise.withResolvers<void>();
    const refresh = vi.fn(async () => {
      await gate.promise;
      return sessionResponse('nuevo');
    });
    server.use(http.post(url('/auth/refresh'), refresh));
    const { client } = setup('viejo');
    const get = () => client.get('/me', { response: profileResponseSchema, auth: true });

    const both = Promise.all([get(), get()]);
    await vi.waitFor(() => expect(seen.rejected).toBe(2));
    await settle();
    gate.resolve();

    await expect(both).resolves.toEqual([profile, profile]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen.authorizations.slice(2)).toEqual(['Bearer nuevo', 'Bearer nuevo']);
  });

  it('si el refresh da 401, los dos fallan y la sesión vence una sola vez', async () => {
    const seen = protectedProfile('nuevo');
    const gate = Promise.withResolvers<void>();
    const refresh = vi.fn(async () => {
      await gate.promise;
      return problem(401, 'unauthenticated');
    });
    server.use(http.post(url('/auth/refresh'), refresh));
    const { client, session, expired } = setup('viejo');

    const both = Promise.allSettled([
      client.get('/me', { auth: true }),
      client.get('/me', { auth: true }),
    ]);
    await vi.waitFor(() => expect(seen.rejected).toBe(2));
    await settle();
    gate.resolve();

    for (const result of await both) {
      expect(result).toMatchObject({ status: 'rejected', reason: { code: 'unauthenticated' } });
    }
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(session.getAccessToken()).toBeNull();
  });

  it('sin token en memoria, como después de recargar, renueva y reintenta', async () => {
    const seen = protectedProfile('nuevo');
    server.use(http.post(url('/auth/refresh'), () => sessionResponse('nuevo')));

    await expect(
      setup().client.get('/me', { response: profileResponseSchema, auth: true }),
    ).resolves.toEqual(profile);
    expect(seen.authorizations).toEqual([null, 'Bearer nuevo']);
  });

  it('el reintento que recibe otro 401 no vuelve a refrescar', async () => {
    const seen = protectedProfile('nunca');
    const refresh = vi.fn(() => sessionResponse('nuevo'));
    server.use(http.post(url('/auth/refresh'), refresh));

    await expect(setup('viejo').client.get('/me', { auth: true })).rejects.toMatchObject({
      status: 401,
      code: 'unauthenticated',
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(seen.rejected).toBe(2);
  });

  it('un 401 que llega después de que otro renovó reintenta sin refrescar', async () => {
    const { client, session, fetchSpy } = setup('viejo');
    server.use(
      http.get(url('/me'), ({ request }) => {
        if (request.headers.get('Authorization') === 'Bearer nuevo') {
          return HttpResponse.json(profile);
        }
        session.setAccessToken('nuevo');
        return problem(401, 'unauthenticated');
      }),
    );

    await expect(
      client.get('/me', { response: profileResponseSchema, auth: true }),
    ).resolves.toEqual(profile);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('un 401 que llega después de cerrar la sesión no la renueva', async () => {
    const { client, session, fetchSpy } = setup('viejo');
    server.use(
      http.get(url('/me'), () => {
        session.clearSession();
        return problem(401, 'unauthenticated');
      }),
    );

    await expect(client.get('/me', { auth: true })).rejects.toMatchObject({
      code: 'unauthenticated',
    });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('el 401 de credenciales inválidas en el login no refresca', async () => {
    server.use(http.post(url('/auth/login'), () => problem(401, 'invalid_credentials')));
    const { client, fetchSpy } = setup();

    await expect(
      client.post('/auth/login', { request: loginRequestSchema, body: credentials }),
    ).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it.each(['/auth/login', '/auth/refresh', '/auth/logout'])(
    '%s nunca dispara un refresh, ni con auth',
    async (path) => {
      server.use(http.post(url(path), () => problem(401, 'unauthenticated')));
      const { client, fetchSpy } = setup('viejo');

      await expect(client.post(path, { auth: true })).rejects.toMatchObject({
        code: 'unauthenticated',
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ['sin auth', false, 'unauthenticated'],
    ['con otro code', true, 'invalid_credentials'],
  ])('un 401 %s no refresca', async (_, auth, code) => {
    server.use(http.get(url('/me'), () => problem(401, code)));
    const { client, fetchSpy } = setup('viejo');

    await expect(client.get('/me', { auth })).rejects.toMatchObject({ code });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('cancelar mientras se renueva evita el reintento y no corta el refresh', async () => {
    const seen = protectedProfile('nuevo');
    const gate = Promise.withResolvers<void>();
    const refresh = vi.fn(async () => {
      await gate.promise;
      return sessionResponse('nuevo');
    });
    server.use(http.post(url('/auth/refresh'), refresh));
    const { client, session } = setup('viejo');
    const controller = new AbortController();

    const pending = client.get('/me', { auth: true, signal: controller.signal });
    await vi.waitFor(() => expect(refresh).toHaveBeenCalled());
    controller.abort();
    gate.resolve();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(session.getAccessToken()).toBe('nuevo');
    expect(seen.authorizations).toHaveLength(1);
  });
});
