// Cliente de la API para el servidor de Next (ADR 0014, #302). SOLO se importa desde Server
// Components y Server Actions: usa `API_ORIGIN` y `PROXY_SECRET`, que nunca van al navegador. Un
// archivo con `'use client'` no puede importarlo (lo verifica `server-api.guard.test.ts`).
//
// Pide directo a Render, sin pasar por el rewrite de Vercel, con `X-Proxy-Secret`. Nunca lanza:
// cualquier falla (sin `API_ORIGIN`, timeout, API dormida o caída, respuesta que no cumple el
// esquema) es `unavailable`, y quien llama sigue como si el servidor no hubiera pedido nada: la
// pantalla pide los datos desde el navegador, con el aviso de RNF-10.

/** Lo mínimo que se le pide a un esquema Zod, para no depender de la versión de `zod`. */
export type ServerApiParser<T> = {
  safeParse: (input: unknown) => { success: true; data: T } | { success: false };
};

export type ServerApiResult<T> =
  { status: 'ok'; data: T } | { status: 'not_found' } | { status: 'unavailable' };

export type ServerApiPostResult<T> =
  | { status: 'ok'; data: T }
  /** La API contestó con un problem+json: `code` es su código estable. */
  | { status: 'rejected'; httpStatus: number; code: string | null }
  | { status: 'unavailable' };

export type ServerApiDeps = {
  apiOrigin?: string | undefined;
  proxySecret?: string | undefined;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  /** Segundos de caché de Next. Sin esto, la lectura no se cachea. */
  revalidateSeconds?: number;
};

/** Tope de los pedidos de lectura: pasado esto la pantalla sigue desde el navegador. */
export const SERVER_API_READ_TIMEOUT_MS = 2_000;
/** Tope de los envíos de un formulario: la API tiene que contestar antes de que Vercel corte. */
export const SERVER_API_WRITE_TIMEOUT_MS = 8_000;

const unavailable = { status: 'unavailable' } as const;

function resolveOrigin(deps: ServerApiDeps): string | null {
  const origin = (deps.apiOrigin ?? process.env.API_ORIGIN)?.trim();
  return origin ? origin.replace(/\/+$/, '') : null;
}

function baseHeaders(deps: ServerApiDeps): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  const proxySecret = deps.proxySecret ?? process.env.PROXY_SECRET;
  if (proxySecret) headers['X-Proxy-Secret'] = proxySecret;
  return headers;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

/**
 * `GET /api/v1<path>` validado con `schema`. `path` empieza con `/` y ya viene con su query string
 * escapada. Un `404` es `not_found` (RN-24: comercio inexistente o desactivado).
 */
export async function serverApiGet<T>(
  path: string,
  schema: ServerApiParser<T>,
  deps: ServerApiDeps = {},
): Promise<ServerApiResult<T>> {
  const origin = resolveOrigin(deps);
  if (!origin) return unavailable;
  const fetchFn = deps.fetchFn ?? fetch;

  try {
    const response = await fetchFn(`${origin}/api/v1${path}`, {
      headers: baseHeaders(deps),
      signal: AbortSignal.timeout(deps.timeoutMs ?? SERVER_API_READ_TIMEOUT_MS),
      // Lo público cambia (precios, reseñas): sin caché salvo que se pida. El sitemap (#449) tolera
      // datos de hace un rato; la ficha no, porque Next no reemplaza lo guardado por un 404 (RN-24).
      ...(deps.revalidateSeconds
        ? { next: { revalidate: deps.revalidateSeconds } }
        : { cache: 'no-store' as const }),
    });
    if (response.status === 404) return { status: 'not_found' };
    if (!response.ok) return unavailable;

    const parsed = schema.safeParse(await readJson(response));
    return parsed.success ? { status: 'ok', data: parsed.data } : unavailable;
  } catch {
    return unavailable;
  }
}

export type ServerApiPostOptions = ServerApiDeps & {
  /** IP del cliente: los límites por IP de la API tienen que ver la de la persona, no la de Vercel. */
  forwardedFor?: string | undefined;
};

/** `POST /api/v1<path>` con un cuerpo JSON y la respuesta validada con `schema`. */
export async function serverApiPost<T>(
  path: string,
  body: unknown,
  schema: ServerApiParser<T>,
  options: ServerApiPostOptions = {},
): Promise<ServerApiPostResult<T>> {
  const origin = resolveOrigin(options);
  if (!origin) return unavailable;
  const fetchFn = options.fetchFn ?? fetch;
  const headers = { ...baseHeaders(options), 'Content-Type': 'application/json' };
  const forwardedFor: Record<string, string> = options.forwardedFor
    ? { 'X-Forwarded-For': options.forwardedFor }
    : {};

  try {
    const response = await fetchFn(`${origin}/api/v1${path}`, {
      method: 'POST',
      headers: { ...headers, ...forwardedFor },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(options.timeoutMs ?? SERVER_API_WRITE_TIMEOUT_MS),
      cache: 'no-store',
    });

    if (response.ok) {
      const parsed = schema.safeParse(await readJson(response));
      return parsed.success ? { status: 'ok', data: parsed.data } : unavailable;
    }

    // Un 502/503 sin problem+json lo devuelve el proxy o Render dormido: no llegó a la API.
    if (!response.headers.get('Content-Type')?.includes('application/problem+json')) {
      return unavailable;
    }
    const problem = await readJson(response);
    const code =
      typeof problem === 'object' &&
      problem !== null &&
      'code' in problem &&
      typeof problem.code === 'string'
        ? problem.code
        : null;
    return { status: 'rejected', httpStatus: response.status, code };
  } catch {
    return unavailable;
  }
}
