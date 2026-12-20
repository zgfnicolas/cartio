import { opaqueAuthTokenSchema } from '@cartio/shared';
import type { CookieOptions, RequestHandler, Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';

export const AUTH_PATH = '/api/v1/auth';
// El nombre, el path y los atributos de las dos cookies de sesión están copiados en la web, que las
// borra al guardar la contraseña (`apps/web/src/lib/auth/password-actions.ts`, #310): si cambian
// acá, hay que cambiarlos allá.
export const REFRESH_COOKIE_NAME = '__Secure-refresh';

export const refreshCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: AUTH_PATH,
} satisfies CookieOptions;

// Indicadora de sesión (#301, ADR 0014): sin secretos, solo le dice al `proxy.ts` de la web que en
// este navegador hay una sesión abierta. La cookie de refresh no sirve para eso porque su `Path`
// es `/api/v1/auth` y el servidor de Next nunca la ve. `Lax` y no `Strict`: un enlace externo a
// una pantalla con sesión (un mail, WhatsApp) tiene que seguir mostrándola. La autorización real
// sigue en la API (ADR 0004).
export const SESSION_INDICATOR_COOKIE_NAME = '__Host-cartio-session';

export const sessionIndicatorCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  path: '/',
} satisfies CookieOptions;

/** La indicadora dura lo mismo que la sesión: `maxAge` en milisegundos, igual al del refresh. */
export function setSessionIndicatorCookie(res: Response, maxAgeMs: number): void {
  res.cookie(SESSION_INDICATOR_COOKIE_NAME, '1', {
    ...sessionIndicatorCookieOptions,
    maxAge: maxAgeMs,
  });
}

export function clearSessionIndicatorCookie(res: Response): void {
  res.clearCookie(SESSION_INDICATOR_COOKIE_NAME, sessionIndicatorCookieOptions);
}

/** Cierra la sesión en el navegador: borra la cookie de refresh y la indicadora. */
export function clearSessionCookies(res: Response): void {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions);
  clearSessionIndicatorCookie(res);
}

const MAX_COOKIE_HEADER_BYTES = 4 * 1024;
const invalidCookie = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');

export function readRefreshCookie(header: string | undefined): string | undefined {
  if (!header) return undefined;
  if (Buffer.byteLength(header) > MAX_COOKIE_HEADER_BYTES) throw invalidCookie();

  let refreshToken: string | undefined;
  for (const part of header.split(';')) {
    const separator = part.indexOf('=');
    const name = (separator === -1 ? part : part.slice(0, separator)).trim();
    if (name !== REFRESH_COOKIE_NAME) continue;
    if (refreshToken !== undefined || separator === -1) throw invalidCookie();
    const parsed = opaqueAuthTokenSchema.safeParse(part.slice(separator + 1).trim());
    if (!parsed.success) throw invalidCookie();
    refreshToken = parsed.data;
  }
  return refreshToken;
}

/**
 * Lee la cookie de refresh para `refresh` y `logout`. Si está mal formada, duplicada o pasa del
 * tope, la rechaza con 401 pero antes borra las dos cookies de sesión: una indicadora que sobrevive
 * a una cookie de refresh inválida le haría creer a `proxy.ts` que hay sesión hasta 7 días (#301).
 */
export function readRefreshCookieOrClear(
  header: string | undefined,
  res: Response,
): string | undefined {
  try {
    return readRefreshCookie(header);
  } catch (error) {
    clearSessionCookies(res);
    throw error;
  }
}

export function requireSessionOrigin(webOrigin: string): RequestHandler {
  return (req, _res, next) => {
    const fetchSite = req.get('Sec-Fetch-Site');
    const allowed =
      fetchSite === undefined
        ? req.get('Origin') === webOrigin
        : fetchSite === 'same-origin' || fetchSite === 'none';
    if (!allowed) return next(new ApiError(403, 'forbidden_origin', 'Origen no permitido'));
    return next();
  };
}
