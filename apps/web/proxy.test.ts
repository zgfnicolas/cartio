// @vitest-environment node
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import nextConfig from './next.config';
import { config, proxy } from './proxy';
import { sessionIndicatorCookieName } from './src/lib/auth/route-protection';

function cspOf(response: Response): string {
  const csp = response.headers.get('Content-Security-Policy');
  if (!csp) throw new Error('La respuesta no trae CSP');
  return csp;
}

function nonceOf(csp: string): string {
  const match = /'nonce-([^']+)'/.exec(csp);
  if (!match?.[1]) throw new Error('La CSP no trae nonce');
  return match[1];
}

describe('proxy: CSP con nonce (ADR 0013)', () => {
  it('pone una CSP con nonce en scripts y estilos y prohíbe que la web se muestre en un iframe', () => {
    const csp = cspOf(proxy(new NextRequest('https://cartio.test/')));
    const nonce = nonceOf(csp);

    expect(csp).toContain(`script-src 'self' 'nonce-${nonce}' 'strict-dynamic' 'wasm-unsafe-eval'`);
    expect(csp).toContain(`style-src 'self' 'nonce-${nonce}'`);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain(
      "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org",
    );
    expect(csp).not.toContain('unsafe-inline');
  });

  it('el nonce tiene 128 bits aleatorios en base64', () => {
    const nonce = nonceOf(cspOf(proxy(new NextRequest('https://cartio.test/'))));
    expect(atob(nonce)).toHaveLength(16);
  });

  it('genera un nonce distinto en cada pedido', () => {
    const first = nonceOf(cspOf(proxy(new NextRequest('https://cartio.test/'))));
    const second = nonceOf(cspOf(proxy(new NextRequest('https://cartio.test/'))));
    expect(first).not.toBe(second);
  });

  it('le pasa a Next el mismo nonce y la misma CSP en el pedido, para que los ponga en sus scripts', () => {
    const response = proxy(new NextRequest('https://cartio.test/'));
    const csp = cspOf(response);
    expect(response.headers.get('x-middleware-request-x-nonce')).toBe(nonceOf(csp));
    expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fuera de desarrollo no permite eval y fuerza HTTPS', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const csp = cspOf(proxy(new NextRequest('https://cartio.test/')));
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("'wasm-unsafe-eval'");
    expect(csp).toContain('upgrade-insecure-requests');
  });

  it('en desarrollo permite eval (React lo usa para depurar), estilos inline para las herramientas de Next (#185) y no fuerza HTTPS', () => {
    vi.stubEnv('NODE_ENV', 'development');
    const csp = cspOf(proxy(new NextRequest('https://cartio.test/')));
    expect(csp).toContain("'unsafe-eval'");
    expect(csp).toContain("style-src 'self' 'unsafe-inline';");
    expect(csp).not.toContain('upgrade-insecure-requests');
  });

  it('con STORAGE_ORIGIN permite la foto y la subida a Storage (plan #74)', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('STORAGE_ORIGIN', 'https://proyecto.supabase.co');
    const csp = cspOf(proxy(new NextRequest('https://cartio.test/perfil')));
    expect(csp).toContain(
      "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org https://proyecto.supabase.co;",
    );
    expect(csp).toContain("connect-src 'self' https://proyecto.supabase.co;");
  });

  it.each([
    ['sin STORAGE_ORIGIN', ''],
    ['con un STORAGE_ORIGIN inválido', 'https://proyecto.supabase.co/storage'],
    ['con un STORAGE_ORIGIN http fuera de desarrollo', 'http://proyecto.supabase.co'],
  ])('%s la CSP no suma ningún origen', (_case, value) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('STORAGE_ORIGIN', value);
    const csp = cspOf(proxy(new NextRequest('https://cartio.test/perfil')));
    expect(csp).toContain(
      "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org;",
    );
    expect(csp).toContain("connect-src 'self';");
    expect(csp).not.toContain('proyecto.supabase.co');
  });

  it('con NEXT_PUBLIC_MAP_TILES_URL suma ese origen a img-src y si es inválido usa OpenStreetMap', () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('NEXT_PUBLIC_MAP_TILES_URL', 'https://tiles.ejemplo.com/{z}/{x}/{y}.png');
    const customCsp = cspOf(proxy(new NextRequest('https://cartio.test/')));
    expect(customCsp).toContain(
      "img-src 'self' data: blob: https://*.supabase.co https://tiles.ejemplo.com;",
    );

    vi.stubEnv('NEXT_PUBLIC_MAP_TILES_URL', 'http://inseguro.test/{z}/{x}/{y}.png');
    const fallbackCsp = cspOf(proxy(new NextRequest('https://cartio.test/')));
    expect(fallbackCsp).toContain(
      "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org;",
    );
  });
});

describe('proxy: noindex fuera de producción (#205)', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('en producción de Vercel no pone X-Robots-Tag', () => {
    vi.stubEnv('VERCEL_ENV', 'production');
    const response = proxy(new NextRequest('https://cartio.test/'));
    expect(response.headers.get('X-Robots-Tag')).toBeNull();
    expect(cspOf(response)).toContain("frame-ancestors 'none'");
  });

  // `undefined` borra la variable: es lo que pasa en local, donde Vercel no la define.
  it.each([
    ['en una vista previa', 'preview'],
    ['en el entorno development de Vercel', 'development'],
    ['en local, sin VERCEL_ENV', undefined],
  ])('%s pone X-Robots-Tag: noindex', (_case, value) => {
    vi.stubEnv('VERCEL_ENV', value);
    const response = proxy(new NextRequest('https://cartio.test/comercios/la-esquina'));
    expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
  });
});

describe('proxy: rutas con sesión (#301, ADR 0014)', () => {
  const indicator = `${sessionIndicatorCookieName}=1`;
  const visit = (path: string, cookie?: string) =>
    proxy(
      new NextRequest(`https://cartio.test${path}`, cookie ? { headers: { cookie } } : undefined),
    );

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['/mis-sellos', '/ingresar?next=%2Fmis-sellos'],
    ['/panel/9f3b2a10-1111-4222-8333-444455556666/menu', null],
    ['/admin/comercios?estado=activos', '/ingresar?next=%2Fadmin%2Fcomercios%3Festado%3Dactivos'],
    ['/perfil/resenas', '/ingresar?next=%2Fperfil%2Fresenas'],
  ])('sin la cookie indicadora, %s redirige al login con next', (path, expected) => {
    const response = visit(path);

    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('Location') ?? '');
    expect(location.origin).toBe('https://cartio.test');
    expect(`${location.pathname}${location.search}`).toBe(
      expected ?? `/ingresar?next=${encodeURIComponent(path)}`,
    );
  });

  it('el redirect lleva la CSP, no se guarda en cachés y no es indexable fuera de producción', () => {
    // Fuera de producción: sin esto el test dependería del `VERCEL_ENV` de quien lo corre.
    vi.stubEnv('VERCEL_ENV', 'preview');
    try {
      const response = visit('/mis-sellos');

      expect(cspOf(response)).toContain("frame-ancestors 'none'");
      expect(response.headers.get('Cache-Control')).toBe('no-store');
      expect(response.headers.get('X-Robots-Tag')).toBe('noindex');
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it.each(['/mis-sellos', '/panel/x/menu', '/admin/denuncias', '/caja', '/perfil/baja'])(
    'con la cookie indicadora, %s sigue de largo con su CSP',
    (path) => {
      const response = visit(path, indicator);

      expect(response.status).toBe(200);
      expect(response.headers.get('Location')).toBeNull();
      expect(response.headers.get('x-middleware-next')).toBe('1');
      expect(nonceOf(cspOf(response))).toBeTruthy();
    },
  );

  it.each([
    '/',
    '/comercios/la-esquina',
    '/ingresar',
    '/registrarse',
    '/sumar-comercio',
    '/demo',
    '/asistente',
    '/verificar-email',
    '/recuperar-contrasena',
    '/definir-contrasena',
    '/terminos-y-privacidad',
  ])('%s es pública: pasa sin la cookie', (path) => {
    const response = visit(path);

    expect(response.status).toBe(200);
    expect(response.headers.get('Location')).toBeNull();
  });

  it('no confunde un prefijo con una ruta pública que solo empieza igual', () => {
    expect(visit('/perfiles-publicos').status).toBe(200);
    expect(visit('/panelista').status).toBe(200);
  });

  it.each(['0', 'basura', 'true'])(
    'es un chequeo optimista: la cookie indicadora con el valor %s también deja pasar (ADR 0014)',
    (value) => {
      const response = visit('/mis-sellos', `${sessionIndicatorCookieName}=${value}`);

      expect(response.status).toBe(200);
      expect(response.headers.get('Location')).toBeNull();
    },
  );

  it('otra cookie con otro nombre no alcanza', () => {
    const response = visit('/mis-sellos', '__Secure-refresh=valor; cartio-session=1');

    expect(response.status).toBe(307);
  });
});

describe('proxy: a qué pedidos se aplica', () => {
  const matches = (url: string, headers?: Record<string, string>) =>
    unstable_doesMiddlewareMatch({ config, nextConfig, url, ...(headers ? { headers } : {}) });

  it.each(['/', '/verificar-email', '/comercios/la-esquina', '/mis-sellos', '/panel/x/menu'])(
    'corre en la página %s',
    (url) => {
      expect(matches(url)).toBe(true);
    },
  );

  it.each([
    '/api/health/ready',
    '/api/v1/auth/refresh',
    '/_next/static/chunks/main.js',
    '/sw.js',
    '/offline.html',
    '/manifest.webmanifest',
    '/icons/icon-192.png',
    '/zxing_reader.wasm',
  ])('no corre en %s', (url) => {
    expect(matches(url)).toBe(false);
  });

  it('no corre en los prefetch de next/link', () => {
    expect(matches('/', { 'next-router-prefetch': '1' })).toBe(false);
  });
});
