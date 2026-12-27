'use client';

// El único cliente de la API que usan las pantallas. Tipa request y response con los esquemas de
// `packages/shared` (ADR 0011) y falla siempre con `ApiError`, salvo que quien llama lo cancele.

import { ApiError, apiErrorFromResponse } from './api-error';
import { apiBasePath, session as defaultSession, type Session } from './session';
import { createTransport, type TransportDeps } from './transport';

/** Lo mínimo que el cliente necesita de un esquema; lo cumplen los de `packages/shared`. */
export type Schema<Output> = {
  safeParse(
    data: unknown,
  ):
    | { success: true; data: Output }
    | { success: false; error: { issues: readonly { code: string; path: PropertyKey[] }[] } };
};

export type ReadOptions<Result> = {
  /** Sin esquema, el cuerpo de la respuesta se ignora. */
  response?: Schema<Result>;
  /** Manda el access token y, si venció, lo renueva una vez. */
  auth?: boolean;
  signal?: AbortSignal | undefined;
};

export type WriteOptions<Body, Result> = ReadOptions<Result> & {
  /** Clave de idempotencia opcional (`Idempotency-Key`) para reintentos seguros. */
  idempotencyKey?: string | undefined;
} & ({ request: Schema<Body>; body: NoInfer<Body> } | { request?: never; body?: never });

export type StreamWriteOptions<Body> = {
  request: Schema<Body>;
  body: NoInfer<Body>;
  /** Los streams requieren sesión por defecto; se puede desactivar para otros usos autenticados. */
  auth?: boolean;
  signal?: AbortSignal | undefined;
};

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Rutas que abren, renuevan o cierran la sesión: un 401 suyo nunca dispara un refresh. */
const sessionPaths = new Set(['/auth/login', '/auth/refresh', '/auth/logout']);

const withoutQuery = (path: string): string => path.split('?', 1)[0] ?? path;

/** Todo se puede reemplazar en los tests: el `fetch`, la espera, el azar y el reloj. */
export type ApiClientDeps = TransportDeps & {
  session?: Pick<Session, 'getAccessToken' | 'refreshSession'>;
};

export function createApiClient({
  session = defaultSession,
  ...transportDeps
}: ApiClientDeps = {}) {
  const fetch = createTransport(transportDeps);

  async function send(
    method: Method,
    path: string,
    payload: string | undefined,
    token: string | null,
    signal: AbortSignal | undefined,
    idempotencyKey?: string,
    stream = false,
    accept?: string,
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Accept:
        accept ?? (stream ? 'text/event-stream' : 'application/json, application/problem+json'),
    };
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    if (token !== null) headers.Authorization = `Bearer ${token}`;
    if (idempotencyKey !== undefined) headers['Idempotency-Key'] = idempotencyKey;
    // Reintenta lo transitorio; rechaza con `ApiError` (o con la cancelación de `signal`).
    const sendRequest = stream ? fetch.singleAttempt : fetch;
    return sendRequest(`${apiBasePath}${path}`, {
      method,
      headers,
      body: payload ?? null,
      signal: signal ?? null,
      credentials: 'same-origin',
      cache: 'no-store',
    });
  }

  async function errorFrom(response: Response, signal: AbortSignal | undefined) {
    const error = await apiErrorFromResponse(response);
    signal?.throwIfAborted();
    return error;
  }

  async function renewAccessToken(used: string | null): Promise<void> {
    const current = session.getAccessToken();
    if (current === used) return session.refreshSession();
    // El token cambió mientras viajaba el pedido: ya lo renovó otro, o se cerró la sesión.
    if (current === null) throw new ApiError(401, 'unauthenticated');
  }

  async function readBody<Result>(
    response: Response,
    schema: Schema<Result>,
    request: { method: Method; path: string; signal: AbortSignal | undefined },
  ): Promise<Result> {
    let text: string;
    try {
      text = await response.text();
    } catch {
      request.signal?.throwIfAborted();
      throw new ApiError(0, 'network_error');
    }
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
    const parsed = schema.safeParse(data);
    if (parsed.success) return parsed.data;
    // Solo dónde falló, nunca los valores ni la query: pueden tener datos de la persona.
    console.error('api.invalid_response', {
      method: request.method,
      path: withoutQuery(request.path),
      status: response.status,
      issues: parsed.error.issues.map(({ code, path }) => ({ code, path })),
    });
    throw new ApiError(response.status, 'invalid_response');
  }

  async function call<Body, Result>(
    method: Method,
    path: string,
    options: WriteOptions<Body, Result>,
  ): Promise<Result> {
    const { request, body, response: schema, auth = false, signal, idempotencyKey } = options;

    let payload: string | undefined;
    if (request) {
      const parsed = request.safeParse(body);
      if (!parsed.success) throw new ApiError(400, 'validation_failed');
      if (parsed.data !== undefined) payload = JSON.stringify(parsed.data);
    }

    const token = auth ? session.getAccessToken() : null;
    let response = await send(method, path, payload, token, signal, idempotencyKey);

    if (auth && response.status === 401 && !sessionPaths.has(withoutQuery(path))) {
      const error = await errorFrom(response, signal);
      if (error.code !== 'unauthenticated') throw error;
      await renewAccessToken(token);
      signal?.throwIfAborted();
      // Un solo reintento: otro 401 sale como error.
      response = await send(
        method,
        path,
        payload,
        session.getAccessToken(),
        signal,
        idempotencyKey,
      );
    }

    if (!response.ok) throw await errorFrom(response, signal);
    if (response.status === 204 || !schema) return undefined as Result;
    return readBody(response, schema, { method, path, signal });
  }

  async function callStream<Body>(
    path: string,
    options: StreamWriteOptions<Body>,
  ): Promise<Response> {
    const { request, body, auth = true, signal } = options;
    const parsed = request.safeParse(body);
    if (!parsed.success) throw new ApiError(400, 'validation_failed');

    const payload = JSON.stringify(parsed.data);
    const token = auth ? session.getAccessToken() : null;
    let response = await send('POST', path, payload, token, signal, undefined, true);

    if (auth && response.status === 401 && !sessionPaths.has(withoutQuery(path))) {
      const error = await errorFrom(response, signal);
      if (error.code !== 'unauthenticated') throw error;
      await renewAccessToken(token);
      signal?.throwIfAborted();
      response = await send(
        'POST',
        path,
        payload,
        session.getAccessToken(),
        signal,
        undefined,
        true,
      );
    }

    if (!response.ok) throw await errorFrom(response, signal);
    if (
      response.headers.get('Content-Type')?.split(';', 1)[0]?.trim().toLowerCase() !==
        'text/event-stream' ||
      response.body === null
    ) {
      await response.body?.cancel().catch(() => undefined);
      throw new ApiError(502, 'invalid_response');
    }
    return response;
  }

  async function getText(
    path: string,
    options: { auth?: boolean; accept?: string; signal?: AbortSignal | undefined } = {},
  ): Promise<{
    text: string;
    contentType: string | null;
    contentDisposition: string | null;
  }> {
    const { auth = true, accept = '*/*', signal } = options;
    const token = auth ? session.getAccessToken() : null;
    let response = await send('GET', path, undefined, token, signal, undefined, false, accept);

    if (auth && response.status === 401 && !sessionPaths.has(withoutQuery(path))) {
      const error = await errorFrom(response, signal);
      if (error.code !== 'unauthenticated') throw error;
      await renewAccessToken(token);
      signal?.throwIfAborted();
      response = await send(
        'GET',
        path,
        undefined,
        session.getAccessToken(),
        signal,
        undefined,
        false,
        accept,
      );
    }

    if (!response.ok) throw await errorFrom(response, signal);
    let text: string;
    try {
      text = await response.text();
    } catch {
      signal?.throwIfAborted();
      throw new ApiError(0, 'network_error');
    }
    return {
      text,
      contentType: response.headers.get('Content-Type'),
      contentDisposition: response.headers.get('Content-Disposition'),
    };
  }

  // Las rutas van sin el prefijo `/api/v1`.
  return {
    get: <Result = void>(path: string, options: ReadOptions<Result> = {}) =>
      call<never, Result>('GET', path, options),
    getText,
    post: <Body = never, Result = void>(path: string, options: WriteOptions<Body, Result> = {}) =>
      call('POST', path, options),
    postStream: <Body>(path: string, options: StreamWriteOptions<Body>) =>
      callStream(path, options),
    put: <Body = never, Result = void>(path: string, options: WriteOptions<Body, Result> = {}) =>
      call('PUT', path, options),
    patch: <Body = never, Result = void>(path: string, options: WriteOptions<Body, Result> = {}) =>
      call('PATCH', path, options),
    delete: <Body = never, Result = void>(path: string, options: WriteOptions<Body, Result> = {}) =>
      call('DELETE', path, options),
  };
}

export const apiClient = createApiClient();
