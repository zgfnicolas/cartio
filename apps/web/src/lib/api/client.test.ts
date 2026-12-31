import {
  loginRequestSchema,
  profileResponseSchema,
  sessionResponseSchema,
  assistantQueryRequestSchema,
  updateProfileRequestSchema,
} from '@cartio/shared';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, expectTypeOf, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { server } from '../../../test/msw-server';
import { ApiError } from './api-error';
import { createApiClient } from './client';
import { maxAttempts } from './retry';
import { createSession } from './session';

const url = (path: string) => new URL(`/api/v1${path}`, location.origin).href;

const profile = profileResponseSchema.parse({
  id: '6f1a2c3e-8b4d-4e5f-9a0b-1c2d3e4f5a6b',
  name: 'Ana',
  email: 'ana@example.com',
  role: 'customer',
  emailVerified: true,
  sharedAccount: false,
  photoUrl: null,
});

const sessionResponse = (accessToken: string) =>
  HttpResponse.json(sessionResponseSchema.parse({ accessToken }));

const credentials = { email: 'ana@example.com', password: 'clave-de-prueba' };

/** Espera instantánea: los tests no esperan segundos de verdad. */
const instantSleep = () => Promise.resolve();

function setup(
  token?: string,
  sleep: (ms: number, signal?: AbortSignal | null) => Promise<void> = instantSleep,
) {
  const session = createSession();
  if (token) session.setAccessToken(token);
  const expired = vi.fn();
  session.onSessionExpired(expired);
  const fetchSpy = vi.fn<typeof fetch>((input, init) => globalThis.fetch(input, init));
  const sleepSpy = vi.fn(sleep);
  // random en 0,5 deja el jitter en 1: las esperas son 1 s, 2 s, 4 s y 8 s exactas.
  const client = createApiClient({ session, fetch: fetchSpy, sleep: sleepSpy, random: () => 0.5 });
  return { client, session, expired, fetchSpy, sleepSpy };
}

/** Un handler que contesta con cada respuesta de la lista y repite la última. */
function sequence(path: string, method: 'get' | 'post', responses: (() => Response)[]) {
  const handler = vi.fn(() =>
    responses[Math.min(handler.mock.calls.length - 1, responses.length - 1)]!(),
  );
  server.use(http[method](url(path), handler));
  return handler;
}

const badGateway = () => HttpResponse.html('<h1>Bad Gateway</h1>', { status: 502 });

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

describe('stream del asistente', () => {
  it('valida la pregunta, autentica y devuelve el stream sin consumirlo como JSON', async () => {
    let received: { headers: Headers; body: unknown } | undefined;
    server.use(
      http.post(url('/assistant/queries'), async ({ request }) => {
        received = { headers: request.headers, body: await request.json() };
        return new HttpResponse('id: 22222222-2222-4222-8222-222222222222\n\n', {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );
    const { client, fetchSpy } = setup('vigente');

    const response = await client.postStream('/assistant/queries', {
      request: assistantQueryRequestSchema,
      body: { question: '  ¿Qué platos veganos hay?  ' },
    });

    expect(received?.body).toEqual({ question: '¿Qué platos veganos hay?' });
    expect(received?.headers.get('Authorization')).toBe('Bearer vigente');
    expect(received?.headers.get('Accept')).toBe('text/event-stream');
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/v1/assistant/queries',
      expect.objectContaining({ method: 'POST', cache: 'no-store' }),
    );
    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(response.body).not.toBeNull();
  });

  it('no repite el POST si el proxy responde con un 502', async () => {
    const handler = sequence('/assistant/queries', 'post', [badGateway]);
    const { client, fetchSpy, sleepSpy } = setup('vigente');

    await expect(
      client.postStream('/assistant/queries', {
        request: assistantQueryRequestSchema,
        body: { question: '¿Qué platos veganos hay?' },
      }),
    ).rejects.toMatchObject({ status: 502, code: 'http_error' });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sleepSpy).not.toHaveBeenCalled();
  });

  it.each([
    [429, 'assistant_minute_limit'],
    [409, 'assistant_query_in_progress'],
    [503, 'assistant_unavailable'],
  ] as const)('conserva Problem Details %s %s sin reintentar', async (status, code) => {
    const handler = sequence('/assistant/queries', 'post', [() => problem(status, code)]);
    const { client, fetchSpy, sleepSpy } = setup('vigente');

    await expect(
      client.postStream('/assistant/queries', {
        request: assistantQueryRequestSchema,
        body: { question: '¿Qué platos veganos hay?' },
      }),
    ).rejects.toMatchObject({ status, code });

    expect(handler).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sleepSpy).not.toHaveBeenCalled();
  });

  it('cancela el cuerpo si la respuesta exitosa no es un stream SSE', async () => {
    const cancelBody = vi.fn();
    server.use(
      http.post(
        url('/assistant/queries'),
        () =>
          new HttpResponse(
            new ReadableStream<Uint8Array>({
              start(controller) {
                controller.enqueue(new TextEncoder().encode('not an event stream'));
              },
              cancel: cancelBody,
            }),
            { headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );
    const { client } = setup('vigente');

    await expect(
      client.postStream('/assistant/queries', {
        request: assistantQueryRequestSchema,
        body: { question: '¿Qué platos veganos hay?' },
      }),
    ).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
    expect(cancelBody).toHaveBeenCalledOnce();
  });

  it('refresca una vez ante 401 antes de que se abra el stream', async () => {
    const authorizations: (string | null)[] = [];
    server.use(
      http.post(url('/auth/refresh'), () => sessionResponse('nuevo')),
      http.post(url('/assistant/queries'), ({ request }) => {
        authorizations.push(request.headers.get('Authorization'));
        if (request.headers.get('Authorization') !== 'Bearer nuevo') {
          return problem(401, 'unauthenticated');
        }
        return new HttpResponse('id: 22222222-2222-4222-8222-222222222222\n\n', {
          headers: { 'Content-Type': 'text/event-stream' },
        });
      }),
    );
    const { client } = setup('viejo');

    await client.postStream('/assistant/queries', {
      request: assistantQueryRequestSchema,
      body: { question: '¿Qué platos veganos hay?' },
    });

    expect(authorizations).toEqual(['Bearer viejo', 'Bearer nuevo']);
  });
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

  it('un cuerpo que se corta a mitad de la lectura da network_error', async () => {
    server.use(
      http.get(
        url('/me'),
        () =>
          new HttpResponse(
            new ReadableStream({ start: (controller) => controller.error(new Error('corte')) }),
            { headers: { 'Content-Type': 'application/json' } },
          ),
      ),
    );

    await expect(
      setup().client.get('/me', { response: profileResponseSchema }),
    ).rejects.toMatchObject({ status: 0, code: 'network_error' });
  });

  it('cancelar mientras se lee el cuerpo no se convierte en un ApiError', async () => {
    let cutBody: (() => void) | undefined;
    const arrived = vi.fn();
    server.use(
      http.get(url('/me'), () => {
        arrived();
        return new HttpResponse(
          new ReadableStream({
            start: (controller) => {
              cutBody = () => controller.error(new Error('corte'));
            },
          }),
          { headers: { 'Content-Type': 'application/json' } },
        );
      }),
    );
    const controller = new AbortController();

    const pending = setup().client.get('/me', {
      response: profileResponseSchema,
      signal: controller.signal,
    });
    await vi.waitFor(() => expect(cutBody).toBeDefined());
    controller.abort();
    cutBody?.();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(arrived).toHaveBeenCalledTimes(1);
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
    const { client, session } = setup('viejo');
    const renew = vi.spyOn(session, 'refreshSession');
    const get = () => client.get('/me', { response: profileResponseSchema, auth: true });

    const both = Promise.all([get(), get()]);
    // Los dos pedidos ya pidieron la renovación; recién ahí se libera el refresh.
    await vi.waitFor(() => expect(renew).toHaveBeenCalledTimes(2));
    expect(seen.rejected).toBe(2);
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
    const renew = vi.spyOn(session, 'refreshSession');

    const both = Promise.allSettled([
      client.get('/me', { auth: true }),
      client.get('/me', { auth: true }),
    ]);
    await vi.waitFor(() => expect(renew).toHaveBeenCalledTimes(2));
    expect(seen.rejected).toBe(2);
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

  it('el reintento tras el refresh reenvía el mismo body', async () => {
    const received: { authorization: string | null; body: unknown }[] = [];
    server.use(
      http.patch(url('/me'), async ({ request }) => {
        const authorization = request.headers.get('Authorization');
        received.push({ authorization, body: await request.json() });
        return authorization === 'Bearer nuevo'
          ? HttpResponse.json(profile)
          : problem(401, 'unauthenticated');
      }),
      http.post(url('/auth/refresh'), () => sessionResponse('nuevo')),
    );

    await setup('viejo').client.patch('/me', {
      auth: true,
      request: updateProfileRequestSchema,
      body: { name: 'Ana María' },
      response: profileResponseSchema,
    });

    expect(received).toEqual([
      { authorization: 'Bearer viejo', body: { name: 'Ana María' } },
      { authorization: 'Bearer nuevo', body: { name: 'Ana María' } },
    ]);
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

describe('reintentos', () => {
  it('un GET con 503, 503 y 200 devuelve los datos tras dos reintentos', async () => {
    const handler = sequence('/me', 'get', [
      () => HttpResponse.html('', { status: 503 }),
      () => problem(503, 'service_unavailable'),
      () => HttpResponse.json(profile),
    ]);
    const { client, sleepSpy } = setup();

    await expect(client.get('/me', { response: profileResponseSchema })).resolves.toEqual(profile);

    expect(handler).toHaveBeenCalledTimes(3);
    expect(sleepSpy.mock.calls.map(([ms]) => ms)).toEqual([1000, 2000]);
  });

  it('un GET que no se recupera termina en server_waking después de agotar los intentos', async () => {
    const handler = sequence('/me', 'get', [badGateway]);
    const { client, sleepSpy } = setup();

    await expect(client.get('/me')).rejects.toMatchObject({
      status: 502,
      code: 'server_waking',
      message: 'El servidor todavía se está despertando. Probá de nuevo en un momento',
    });
    // Sin jitter y con pedidos instantáneos el reloj casi no avanza: mandan los 12 intentos.
    expect(sleepSpy.mock.calls.map(([ms]) => ms)).toEqual([
      1000, 2000, 4000, 8000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000, 15_000,
    ]);
    expect(handler).toHaveBeenCalledTimes(maxAttempts);
  });

  it('un 503 de la propia API que no se recupera conserva su code', async () => {
    sequence('/me', 'get', [() => problem(503, 'storage_unavailable')]);

    await expect(setup().client.get('/me')).rejects.toMatchObject({
      status: 503,
      code: 'storage_unavailable',
    });
  });

  it('un GET repite un corte de red', async () => {
    const handler = sequence('/me', 'get', [
      () => HttpResponse.error(),
      () => HttpResponse.json(profile),
    ]);

    await expect(setup().client.get('/me', { response: profileResponseSchema })).resolves.toEqual(
      profile,
    );
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('un POST con 504 no se reintenta: el pedido pudo haberse aplicado', async () => {
    const handler = sequence('/auth/logout', 'post', [
      () => HttpResponse.html('', { status: 504 }),
    ]);

    await expect(setup().client.post('/auth/logout')).rejects.toMatchObject({
      status: 504,
      code: 'http_error',
      message: 'Algo salió mal de nuestro lado. Probá de nuevo en un momento',
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('un POST con 503 de la propia API no se reintenta', async () => {
    const handler = sequence('/auth/logout', 'post', [() => problem(503, 'service_unavailable')]);

    await expect(setup().client.post('/auth/logout')).rejects.toMatchObject({
      code: 'service_unavailable',
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('un POST con 502 sin problem+json sí se reintenta: no llegó a la API', async () => {
    const handler = sequence('/auth/logout', 'post', [
      badGateway,
      () => new HttpResponse(null, { status: 204 }),
    ]);

    await expect(setup().client.post('/auth/logout')).resolves.toBeUndefined();
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('un POST no repite un corte de red', async () => {
    const handler = sequence('/auth/logout', 'post', [() => HttpResponse.error()]);

    await expect(setup().client.post('/auth/logout')).rejects.toMatchObject({
      status: 0,
      code: 'network_error',
    });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('abortar durante la espera corta el reintento sin otro pedido', async () => {
    const handler = sequence('/me', 'get', [badGateway]);
    const waiting = vi.fn();
    // Espera hasta que se cancela, como la de verdad, y entonces rechaza con el motivo.
    const { client } = setup(undefined, async (_ms, signal) => {
      waiting();
      await new Promise<void>((resolve) => {
        signal?.addEventListener('abort', () => resolve(), { once: true });
      });
      signal?.throwIfAborted();
    });
    const controller = new AbortController();

    const pending = client.get('/me', { signal: controller.signal });
    await vi.waitFor(() => expect(waiting).toHaveBeenCalled());
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('el reintento después del refresh también espera si el servidor tarda', async () => {
    const attempts = vi.fn<(authorization: string | null) => void>();
    server.use(
      http.get(url('/me'), ({ request }) => {
        attempts(request.headers.get('Authorization'));
        if (request.headers.get('Authorization') !== 'Bearer nuevo') {
          return problem(401, 'unauthenticated');
        }
        return attempts.mock.calls.length < 4 ? badGateway() : HttpResponse.json(profile);
      }),
      http.post(url('/auth/refresh'), () => sessionResponse('nuevo')),
    );

    await expect(
      setup('viejo').client.get('/me', { response: profileResponseSchema, auth: true }),
    ).resolves.toEqual(profile);
    expect(attempts.mock.calls.map(([header]) => header)).toEqual([
      'Bearer viejo',
      'Bearer nuevo',
      'Bearer nuevo',
      'Bearer nuevo',
    ]);
  });

  it('envía el header Idempotency-Key cuando se indica en un POST', async () => {
    const seenKeys: (string | null)[] = [];
    server.use(
      http.post(url('/idempotent'), ({ request }) => {
        seenKeys.push(request.headers.get('Idempotency-Key'));
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await setup().client.post('/idempotent', { idempotencyKey: 'clave-idempotencia-1' });
    expect(seenKeys).toEqual(['clave-idempotencia-1']);
  });

  it('conserva Idempotency-Key al reintentar un POST tras renovar un 401', async () => {
    const seen: { auth: string | null; key: string | null }[] = [];
    server.use(
      http.post(url('/idempotent-auth'), ({ request }) => {
        seen.push({
          auth: request.headers.get('Authorization'),
          key: request.headers.get('Idempotency-Key'),
        });
        if (request.headers.get('Authorization') !== 'Bearer nuevo') {
          return problem(401, 'unauthenticated');
        }
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(url('/auth/refresh'), () => sessionResponse('nuevo')),
    );

    await setup('viejo').client.post('/idempotent-auth', {
      auth: true,
      idempotencyKey: 'clave-idempotencia-401',
    });
    expect(seen).toEqual([
      { auth: 'Bearer viejo', key: 'clave-idempotencia-401' },
      { auth: 'Bearer nuevo', key: 'clave-idempotencia-401' },
    ]);
  });
});

describe('getText', () => {
  it('devuelve texto plano junto con Content-Type y Content-Disposition respetando Accept', async () => {
    let seenAccept: string | null = null;
    server.use(
      http.get(url('/export-csv'), ({ request }) => {
        seenAccept = request.headers.get('Accept');
        return new HttpResponse('col1,col2\n1,2\n', {
          status: 200,
          headers: {
            'Content-Type': 'text/csv; charset=utf-8',
            'Content-Disposition': 'attachment; filename="informe.csv"',
          },
        });
      }),
    );

    const result = await setup('vigente').client.getText('/export-csv', {
      auth: true,
      accept: 'text/csv, application/problem+json',
    });

    expect(seenAccept).toBe('text/csv, application/problem+json');
    expect(result).toEqual({
      text: 'col1,col2\n1,2\n',
      contentType: 'text/csv; charset=utf-8',
      contentDisposition: 'attachment; filename="informe.csv"',
    });
  });

  it('renueva el access token tras 401 y reintenta getText', async () => {
    const auths: (string | null)[] = [];
    server.use(
      http.get(url('/export-auth'), ({ request }) => {
        auths.push(request.headers.get('Authorization'));
        if (request.headers.get('Authorization') !== 'Bearer nuevo') {
          return problem(401, 'unauthenticated');
        }
        return new HttpResponse('ok', {
          status: 200,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      }),
      http.post(url('/auth/refresh'), () => sessionResponse('nuevo')),
    );

    const result = await setup('viejo').client.getText('/export-auth', { auth: true });
    expect(result.text).toBe('ok');
    expect(auths).toEqual(['Bearer viejo', 'Bearer nuevo']);
  });

  it('lanza ApiError ante un error problem+json y propaga abort', async () => {
    server.use(http.get(url('/export-limit'), () => problem(429, 'rate_limited')));

    await expect(setup('vigente').client.getText('/export-limit', { auth: true })).rejects.toThrow(
      ApiError,
    );

    const controller = new AbortController();
    controller.abort();
    await expect(
      setup('vigente').client.getText('/export-limit', { auth: true, signal: controller.signal }),
    ).rejects.toThrow();
  });
});
