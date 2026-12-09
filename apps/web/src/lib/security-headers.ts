// Headers de seguridad de la web (ADR 0013). La CSP con nonce la arma `proxy.ts` en cada pedido;
// los headers fijos los pone `next.config.ts`. Ninguno se aplica a `/api/*`: esas respuestas
// conservan los headers de la API.

/** Headers fijos de todas las páginas y archivos de la web. */
export const staticSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // Vercel pone HSTS en *.vercel.app, pero no en un dominio propio.
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  // Aísla la ventana de las que abra otro sitio (window.opener).
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  {
    key: 'Permissions-Policy',
    // Solo cámara (lector de QR) y ubicación (mapa), y solo del propio sitio.
    value:
      'camera=(self), geolocation=(self), microphone=(), payment=(), usb=(), browsing-topics=()',
  },
] as const;

/** CSP de la página "Sin conexión": HTML estático sin JavaScript, con estilos inline. */
export const offlinePageCsp =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** Nonce de un solo uso: 128 bits aleatorios en base64. */
export function createNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes));
}

/** CSP de las páginas de Next, con el nonce del pedido. En desarrollo React necesita `eval`. */
export function buildContentSecurityPolicy(nonce: string, isDev: boolean): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data: blob: https://*.supabase.co",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ['upgrade-insecure-requests']),
  ].join('; ');
}
