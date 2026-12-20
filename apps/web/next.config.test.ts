// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

import nextConfig from './next.config';

async function headerRules() {
  if (!nextConfig.headers) throw new Error('next.config no define headers()');
  return nextConfig.headers();
}

describe('next.config: headers de seguridad (ADR 0013)', () => {
  it('pone nosniff, Referrer-Policy y Permissions-Policy en todo menos /api', async () => {
    const rule = (await headerRules()).find((r) => r.source === '/((?!api/).*)');
    const headers = Object.fromEntries((rule?.headers ?? []).map((h) => [h.key, h.value]));

    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(headers['Strict-Transport-Security']).toContain('max-age=63072000');
    expect(headers['Cross-Origin-Opener-Policy']).toBe('same-origin');
    expect(headers['Permissions-Policy']).toContain('camera=(self)');
    expect(headers['Permissions-Policy']).toContain('geolocation=(self)');
    expect(headers['Permissions-Policy']).toContain('microphone=()');
  });

  it('no tiene reglas para /api: esas respuestas conservan los headers de la API', async () => {
    const sources = (await headerRules()).map((r) => r.source);
    expect(sources.some((s) => s.startsWith('/api'))).toBe(false);
    // La regla general excluye /api con un lookahead negativo.
    expect(sources).toContain('/((?!api/).*)');
  });

  it('la página "Sin conexión" tiene una CSP que no permite scripts', async () => {
    const rule = (await headerRules()).find((r) => r.source === '/offline.html');
    const csp = rule?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('script-src');
    expect(csp).toContain("frame-ancestors 'none'");
  });

  it('el service worker no queda en la caché HTTP, para que una versión nueva llegue enseguida', async () => {
    const rule = (await headerRules()).find((r) => r.source === '/sw.js');
    const cacheControl = rule?.headers.find((h) => h.key === 'Cache-Control')?.value;
    expect(cacheControl).toContain('no-cache');
  });
});

describe('next.config: proxy de /api en desarrollo', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function rewrites() {
    if (!nextConfig.rewrites) throw new Error('next.config no define rewrites()');
    return nextConfig.rewrites();
  }

  it('fuera de desarrollo no reescribe /api: en Vercel lo hace vercel.json', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    expect(await rewrites()).toEqual([]);
  });

  it('en desarrollo reenvía /api a la API local, sin secreto', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(await rewrites()).toEqual([
      { source: '/api/:path*', destination: 'http://localhost:3000/api/:path*' },
    ]);
  });

  it('no usa el optimizador de imágenes', () => {
    expect(nextConfig.images?.unoptimized).toBe(true);
  });
});

describe('next.config: Server Actions (ADR 0014, #302)', () => {
  it('limita el cuerpo de un Server Action a 20 kB', () => {
    expect(nextConfig.experimental?.serverActions?.bodySizeLimit).toBe('20kb');
  });
});
