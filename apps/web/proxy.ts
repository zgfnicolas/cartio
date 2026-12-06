// Proxy de Next solo para headers (ADR 0013): arma la CSP con un nonce nuevo en cada pedido de
// página. No reenvía `/api` (eso lo hace `vercel.json` en la CDN) ni protege rutas: la sesión vive
// solo en el navegador (ADR 0004).
import { NextResponse, type NextRequest } from 'next/server';

import { buildContentSecurityPolicy, createNonce } from '@/lib/security-headers';

export function proxy(request: NextRequest) {
  const nonce = createNonce();
  const csp = buildContentSecurityPolicy(nonce, process.env.NODE_ENV === 'development');

  // Next lee el nonce de la CSP del pedido y lo pone en sus scripts al renderizar.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Todo menos `/api`, los archivos estáticos de Next y los de `public/` que no son páginas.
      source:
        '/((?!api/|_next/static/|_next/image|sw\\.js$|offline\\.html$|manifest\\.webmanifest$|icons/|favicon\\.ico$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
