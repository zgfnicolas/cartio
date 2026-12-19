// Proxy de Next (ADR 0013 y 0014). Hace dos cosas en cada pedido de página:
// - arma la CSP con un nonce nuevo;
// - en las pantallas con sesión, redirige al login si falta la cookie indicadora que emite la API.
//   Es un chequeo optimista: la cookie no tiene secretos y puede estar vencida, así que
//   `RequireSession` y la API siguen decidiendo (ADR 0004). No reenvía `/api`: eso lo hace
//   `vercel.json` en la CDN.
import { NextResponse, type NextRequest } from 'next/server';

import {
  isProtectedPath,
  loginPath,
  sessionIndicatorCookieName,
} from '@/lib/auth/route-protection';
import {
  buildContentSecurityPolicy,
  createNonce,
  parseStorageOrigin,
  parseTileOrigin,
} from '@/lib/security-headers';

export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const isDev = process.env.NODE_ENV === 'development';
  // Solo de servidor: el origen de Supabase Storage para la foto de perfil (plan #74).
  const storageOrigin = parseStorageOrigin(process.env.STORAGE_ORIGIN, isDev);
  const tileOrigin = parseTileOrigin(process.env.NEXT_PUBLIC_MAP_TILES_URL, isDev);
  const csp = buildContentSecurityPolicy(nonce, isDev, storageOrigin, tileOrigin);

  function withSecurityHeaders(response: NextResponse): NextResponse {
    response.headers.set('Content-Security-Policy', csp);
    // Las vistas previas y `cartio-dev` se ven sin login (#205): que no las indexen los buscadores.
    // Vercel define `VERCEL_ENV` (`production`, `preview` o `development`); en local no existe y
    // también lleva `noindex`, que ahí no molesta.
    if (process.env.VERCEL_ENV !== 'production') {
      response.headers.set('X-Robots-Tag', 'noindex');
    }
    return response;
  }

  // ADR 0014: sin la cookie indicadora de sesión, una pantalla con sesión no se renderiza.
  const { pathname, search } = request.nextUrl;
  if (isProtectedPath(pathname) && !request.cookies.has(sessionIndicatorCookieName)) {
    const redirect = NextResponse.redirect(new URL(loginPath(`${pathname}${search}`), request.url));
    // Que ninguna caché guarde el redirect: la misma URL con sesión tiene que renderizar.
    redirect.headers.set('Cache-Control', 'no-store');
    return withSecurityHeaders(redirect);
  }

  // Next lee el nonce de la CSP del pedido y lo pone en sus scripts al renderizar.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  return withSecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }));
}

export const config = {
  matcher: [
    {
      // Todo menos `/api`, los archivos estáticos de Next y los de `public/` que no son páginas.
      source:
        '/((?!api/|_next/static/|_next/image|sw\\.js$|offline\\.html$|manifest\\.webmanifest$|icons/|favicon\\.ico$|zxing_reader\\.wasm$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
