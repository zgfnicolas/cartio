import { merchantProfileResponseSchema, merchantOnboardingResponseSchema } from '@cartio/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import { serverApiGet, serverApiPost } from './server-api';

const apiOrigin = 'https://api.cartio.test';
const schema = z.strictObject({ name: z.string() });

type Fetch = typeof fetch;

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });

const problem = (status: number, code: string) =>
  new Response(JSON.stringify({ status, code, title: 'Un problema' }), {
    status,
    headers: { 'Content-Type': 'application/problem+json' },
  });

function fetchReturning(response: Response | (() => Response)) {
  return vi.fn<Fetch>(() =>
    Promise.resolve(typeof response === 'function' ? response() : response),
  );
}

/** Un fetch que no contesta hasta que vence el `AbortSignal`, como una API dormida. */
const hangingFetch: Fetch = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new Error('abortado')));
  });

describe('serverApiGet', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('pide a la API con el secreto del proxy y valida la respuesta con el esquema', async () => {
    const fetchFn = fetchReturning(json({ name: 'Café Aurora' }));

    const result = await serverApiGet('/merchants/cafe-aurora', schema, {
      apiOrigin: `${apiOrigin}/`,
      proxySecret: 'secreto-de-prueba',
      fetchFn,
    });

    expect(result).toEqual({ status: 'ok', data: { name: 'Café Aurora' } });
    expect(fetchFn).toHaveBeenCalledOnce();
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`${apiOrigin}/api/v1/merchants/cafe-aurora`);
    expect(new Headers(init?.headers).get('X-Proxy-Secret')).toBe('secreto-de-prueba');
    expect(new Headers(init?.headers).get('Accept')).toBe('application/json');
    expect(init?.cache).toBe('no-store');
  });

  it('toma API_ORIGIN y PROXY_SECRET del entorno si no se pasan', async () => {
    vi.stubEnv('API_ORIGIN', apiOrigin);
    vi.stubEnv('PROXY_SECRET', 'del-entorno');
    const fetchFn = fetchReturning(json({ name: 'x' }));

    await serverApiGet('/merchants', schema, { fetchFn });

    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`${apiOrigin}/api/v1/merchants`);
    expect(new Headers(init?.headers).get('X-Proxy-Secret')).toBe('del-entorno');
  });

  it('sin PROXY_SECRET no manda el header', async () => {
    vi.stubEnv('PROXY_SECRET', '');
    const fetchFn = fetchReturning(json({ name: 'x' }));

    await serverApiGet('/merchants', schema, { apiOrigin, fetchFn });

    expect(new Headers(fetchFn.mock.calls[0]![1]?.headers).has('X-Proxy-Secret')).toBe(false);
  });

  it('sin API_ORIGIN no pide nada y queda sin datos', async () => {
    vi.stubEnv('API_ORIGIN', '');
    const fetchFn = fetchReturning(json({ name: 'x' }));

    await expect(serverApiGet('/merchants', schema, { fetchFn })).resolves.toEqual({
      status: 'unavailable',
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('rn24 un 404 es not_found, distinto de una API que no responde', async () => {
    const result = await serverApiGet('/merchants/no-existe', schema, {
      apiOrigin,
      fetchFn: fetchReturning(problem(404, 'not_found')),
    });

    expect(result).toEqual({ status: 'not_found' });
  });

  it.each([500, 502, 503, 504])('un %s deja la pantalla sin datos del servidor', async (status) => {
    const result = await serverApiGet('/merchants', schema, {
      apiOrigin,
      fetchFn: fetchReturning(new Response('', { status })),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it.each([
    ['con un campo de más', { name: 'x', extra: 1 }],
    ['sin el campo pedido', {}],
    ['con otro tipo', { name: 3 }],
  ])('una respuesta %s no cumple el esquema', async (_case, body) => {
    const result = await serverApiGet('/merchants', schema, {
      apiOrigin,
      fetchFn: fetchReturning(json(body)),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('un cuerpo que no es JSON no rompe', async () => {
    const result = await serverApiGet('/merchants', schema, {
      apiOrigin,
      fetchFn: fetchReturning(new Response('<html>', { status: 200 })),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('una API que no contesta a tiempo corta con el tope y no lanza', async () => {
    const result = await serverApiGet('/merchants', schema, {
      apiOrigin,
      fetchFn: hangingFetch,
      timeoutMs: 20,
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('un corte de red no lanza', async () => {
    const result = await serverApiGet('/merchants', schema, {
      apiOrigin,
      fetchFn: vi.fn<Fetch>(() => Promise.reject(new TypeError('fetch failed'))),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('valida con los esquemas reales de packages/shared', async () => {
    const result = await serverApiGet('/merchants/x', merchantProfileResponseSchema, {
      apiOrigin,
      fetchFn: fetchReturning(json({ id: 'no-es-un-perfil' })),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });
});

describe('topes por defecto', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('la lectura corta a los 2 s y la escritura a los 8 s', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchFn = fetchReturning(json({ name: 'x' }));

    await serverApiGet('/merchants', schema, { apiOrigin, fetchFn });
    await serverApiPost('/x', {}, schema, {
      apiOrigin,
      fetchFn: fetchReturning(json({ name: 'x' })),
    });

    expect(timeout).toHaveBeenNthCalledWith(1, 2_000);
    expect(timeout).toHaveBeenNthCalledWith(2, 8_000);
  });
});

describe('serverApiPost', () => {
  const body = { merchantName: 'Café Aurora' };
  const accepted = {
    message: 'Recibimos tu solicitud. Te vamos a escribir por email para coordinar el alta',
  };

  it('manda el JSON con el secreto, la IP del cliente y valida la respuesta', async () => {
    const fetchFn = fetchReturning(json(accepted, { status: 202 }));

    const result = await serverApiPost(
      '/merchants/onboarding-requests',
      body,
      merchantOnboardingResponseSchema,
      {
        apiOrigin,
        proxySecret: 'secreto-de-prueba',
        forwardedFor: '190.1.2.3',
        fetchFn,
      },
    );

    expect(result).toEqual({ status: 'ok', data: accepted });
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(`${apiOrigin}/api/v1/merchants/onboarding-requests`);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify(body));
    const headers = new Headers(init?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(headers.get('X-Proxy-Secret')).toBe('secreto-de-prueba');
    expect(headers.get('X-Forwarded-For')).toBe('190.1.2.3');
  });

  it('sin IP del cliente no inventa el header', async () => {
    const fetchFn = fetchReturning(json(accepted, { status: 202 }));

    await serverApiPost('/x', body, merchantOnboardingResponseSchema, { apiOrigin, fetchFn });

    expect(new Headers(fetchFn.mock.calls[0]![1]?.headers).has('X-Forwarded-For')).toBe(false);
  });

  it.each([
    [429, 'rate_limited'],
    [503, 'onboarding_unavailable'],
    [400, 'validation_failed'],
  ])('un %s con problem+json queda rechazado con su código (%s)', async (status, code) => {
    const result = await serverApiPost('/x', body, merchantOnboardingResponseSchema, {
      apiOrigin,
      fetchFn: fetchReturning(problem(status, code)),
    });

    expect(result).toEqual({ status: 'rejected', httpStatus: status, code });
  });

  it.each([502, 503, 504])(
    'un %s sin problem+json es el proxy o Render dormido: no llegó a la API',
    async (status) => {
      const result = await serverApiPost('/x', body, merchantOnboardingResponseSchema, {
        apiOrigin,
        fetchFn: fetchReturning(new Response('', { status })),
      });

      expect(result).toEqual({ status: 'unavailable' });
    },
  );

  it('una respuesta exitosa que no cumple el esquema no se da por buena', async () => {
    const result = await serverApiPost('/x', body, merchantOnboardingResponseSchema, {
      apiOrigin,
      fetchFn: fetchReturning(json({ message: 'otro mensaje' }, { status: 202 })),
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('una API que no contesta a tiempo no lanza', async () => {
    const result = await serverApiPost('/x', body, merchantOnboardingResponseSchema, {
      apiOrigin,
      fetchFn: hangingFetch,
      timeoutMs: 20,
    });

    expect(result).toEqual({ status: 'unavailable' });
  });

  it('un problem+json sin code queda rechazado con code null', async () => {
    const result = await serverApiPost('/x', body, merchantOnboardingResponseSchema, {
      apiOrigin,
      fetchFn: fetchReturning(
        new Response('{"status":409}', {
          status: 409,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      ),
    });

    expect(result).toEqual({ status: 'rejected', httpStatus: 409, code: null });
  });
});
