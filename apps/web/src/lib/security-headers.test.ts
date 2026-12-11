import { describe, expect, it } from 'vitest';

import { buildContentSecurityPolicy, parseStorageOrigin } from './security-headers';

const storageOrigin = 'https://proyecto.supabase.co';

/** Directivas de la CSP, por nombre. */
function directivesOf(csp: string): Map<string, string> {
  return new Map(
    csp.split('; ').map((directive) => {
      const [name = '', ...sources] = directive.split(' ');
      return [name, sources.join(' ')];
    }),
  );
}

describe('parseStorageOrigin', () => {
  it('acepta un origen https sin ruta', () => {
    expect(parseStorageOrigin(storageOrigin, false)).toBe(storageOrigin);
  });

  it.each([
    ['con ruta', 'https://proyecto.supabase.co/storage/v1'],
    ['con barra final', 'https://proyecto.supabase.co/'],
    ['con query', 'https://proyecto.supabase.co?x=1'],
    ['con usuario', 'https://user@proyecto.supabase.co'],
    ['http en producción', 'http://proyecto.supabase.co'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,hola'],
    ['un comodín', 'https://*.supabase.co'],
    ['dos orígenes', 'https://a.supabase.co https://b.supabase.co'],
    ['texto suelto', 'proyecto.supabase.co'],
    ['vacío', ''],
    ['sin definir', undefined],
  ])('%s → undefined', (_case, value) => {
    expect(parseStorageOrigin(value, false)).toBeUndefined();
  });

  it('acepta http solo en desarrollo, para un Storage local', () => {
    expect(parseStorageOrigin('http://127.0.0.1:54321', true)).toBe('http://127.0.0.1:54321');
    expect(parseStorageOrigin('http://127.0.0.1:54321', false)).toBeUndefined();
  });
});

describe('buildContentSecurityPolicy', () => {
  it('sin origen de Storage es la CSP de siempre', () => {
    expect(buildContentSecurityPolicy('abc', false)).toBe(
      "default-src 'self'; script-src 'self' 'nonce-abc' 'strict-dynamic' 'wasm-unsafe-eval'; " +
        "style-src 'self' 'nonce-abc'; img-src 'self' data: blob: https://*.supabase.co; font-src 'self'; " +
        "connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; " +
        "base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
    );
    expect(buildContentSecurityPolicy('abc', false, undefined)).toBe(
      buildContentSecurityPolicy('abc', false),
    );
  });

  it('en producción style-src lleva el nonce y no permite estilos inline', () => {
    const directives = directivesOf(buildContentSecurityPolicy('abc', false));

    expect(directives.get('style-src')).toBe("'self' 'nonce-abc'");
  });

  it('en desarrollo style-src permite estilos inline, sin nonce que lo anule', () => {
    const dev = directivesOf(buildContentSecurityPolicy('abc', true));
    const prod = directivesOf(buildContentSecurityPolicy('abc', false));

    expect(dev.get('style-src')).toBe("'self' 'unsafe-inline'");
    expect(dev.get('script-src')).toBe(
      "'self' 'nonce-abc' 'strict-dynamic' 'wasm-unsafe-eval' 'unsafe-eval'",
    );
    expect(dev.has('upgrade-insecure-requests')).toBe(false);
    // Las mismas directivas en los dos sentidos: desarrollo no pierde ninguna de producción.
    expect([...dev.keys()]).toEqual(
      [...prod.keys()].filter((name) => name !== 'upgrade-insecure-requests'),
    );
    for (const [name, sources] of dev) {
      if (name === 'style-src' || name === 'script-src') continue;
      expect(sources, name).toBe(prod.get(name));
    }
  });

  it('con origen de Storage lo suma solo a img-src y connect-src', () => {
    const without = directivesOf(buildContentSecurityPolicy('abc', false));
    const withStorage = directivesOf(buildContentSecurityPolicy('abc', false, storageOrigin));

    expect(withStorage.get('img-src')).toBe(
      `'self' data: blob: https://*.supabase.co ${storageOrigin}`,
    );
    expect(withStorage.get('connect-src')).toBe(`'self' ${storageOrigin}`);
    expect([...withStorage.keys()]).toEqual([...without.keys()]);
    for (const [name, sources] of withStorage) {
      if (name === 'img-src' || name === 'connect-src') continue;
      expect(sources, name).toBe(without.get(name));
      expect(sources, name).not.toContain(storageOrigin);
    }
  });
});
