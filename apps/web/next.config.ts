// Configuración de Next.js (ADR 0013, ADR 0014). La web es solo frontend: Server Actions solo en
// formularios públicos sin sesión (`/sumar-comercio` y los de contraseña), sin Route Handlers con lógica y sin el optimizador de
// imágenes ni `next/og`.
import type { NextConfig } from 'next';

import { offlinePageCsp, staticSecurityHeaders } from './src/lib/security-headers';

/** Destino de `/api` en desarrollo. En Vercel lo resuelve `vercel.json`, con el secreto del proxy. */
const DEV_API_ORIGIN = 'http://localhost:3000';

const nextConfig: NextConfig = {
  // El optimizador de imágenes tuvo ejecuciones remotas de código: se sirven tal cual.
  images: { unoptimized: true },
  poweredByHeader: false,

  // Los Server Actions (`/sumar-comercio` y los de contraseña) pesan pocos kB: el tope por defecto
  // (1 MB) sobra (ADR 0014).
  experimental: { serverActions: { bodySizeLimit: '20kb' } },
  reactStrictMode: true,

  // Headers fijos en todo menos `/api/*`, que conserva los de la API. La CSP de las páginas la
  // pone `proxy.ts`, con nonce.
  headers() {
    return Promise.resolve([
      { source: '/((?!api/).*)', headers: [...staticSecurityHeaders] },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/offline.html',
        headers: [{ key: 'Content-Security-Policy', value: offlinePageCsp }],
      },
    ]);
  },

  // Solo en desarrollo: `next dev` reenvía `/api` a la API local, sin CORS.
  rewrites() {
    if (process.env.NODE_ENV !== 'development') return Promise.resolve([]);
    return Promise.resolve([
      { source: '/api/:path*', destination: `${DEV_API_ORIGIN}/api/:path*` },
    ]);
  },
};

export default nextConfig;
