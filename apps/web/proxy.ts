// Proxy de Next solo para headers (ADR 0013): arma la CSP con un nonce nuevo en cada pedido de
// página. No reenvía `/api` (eso lo hace `vercel.json` en la CDN) ni protege rutas: la sesión vive
// solo en el navegador (ADR 0004).
import { NextResponse, type NextRequest } from 'next/server';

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

  // Next lee el nonce de la CSP del pedido y lo pone en sus scripts al renderizar.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  // Las vistas previas y `cartio-dev` se ven sin login (#205): que no las indexen los buscadores.
  // Vercel define `VERCEL_ENV` (`production`, `preview` o `development`); en local no existe y
  // también lleva `noindex`, que ahí no molesta.
  if (process.env.VERCEL_ENV !== 'production') {
    response.headers.set('X-Robots-Tag', 'noindex');
  }
  return response;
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
