// Protección optimista de rutas en el servidor (#301, ADR 0014). Archivo puro, sin imports: lo usa
// `proxy.ts`, que no debería arrastrar `@cartio/shared` ni el resto de la web.

export const loginRoute = '/ingresar';

/**
 * Cookie indicadora que emite la API junto con la de refresh (`apps/api/src/modules/auth/auth-cookie.ts`).
 * No tiene secretos: solo dice que en este navegador hubo un login. El servidor de Next no ve la
 * cookie de refresh (su `Path` es `/api/v1/auth`), así que `proxy.ts` mira esta.
 */
export const sessionIndicatorCookieName = '__Host-cartio-session';

/**
 * Pantallas que exigen sesión (las que montan `RequireSession`). Una pantalla nueva con sesión se
 * suma acá: `route-protection.test.ts` falla si alguna queda afuera.
 */
export const protectedPathPrefixes = [
  '/admin',
  '/caja',
  '/canjes',
  '/escanear',
  '/favoritos',
  '/mi-qr',
  '/mis-sellos',
  '/panel',
  '/perfil',
  '/resenas',
] as const;

export function isProtectedPath(pathname: string): boolean {
  return protectedPathPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/** Login que, al terminar, vuelve a `next`: `/ingresar?next=%2Fperfil`. */
export function loginPath(next: string): string {
  return `${loginRoute}?${new URLSearchParams({ next }).toString()}`;
}
