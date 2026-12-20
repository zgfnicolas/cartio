// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { isProtectedPath, loginPath, protectedPathPrefixes } from './route-protection';

const appDir = fileURLToPath(new URL('../../../app', import.meta.url));

/** Todos los archivos `.tsx` de `app/` que no son tests, con su ruta en la URL. */
function appFiles(dir = appDir): { file: string; urlPath: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return appFiles(path);
    if (!name.endsWith('.tsx') || name.endsWith('.test.tsx')) return [];
    const segments = relative(appDir, dir)
      .split(sep)
      // Los grupos de rutas, como `(customer)`, no forman parte de la URL.
      .filter((segment) => segment !== '' && !/^\(.*\)$/.test(segment));
    return [{ file: path, urlPath: `/${segments.join('/')}` }];
  });
}

describe('isProtectedPath', () => {
  it.each([
    '/mis-sellos',
    '/mis-sellos/',
    '/panel',
    '/panel/abc/menu',
    '/admin/comercios/nuevo',
    '/admin//x',
    '/perfil/baja',
  ])('%s exige sesión', (pathname) => {
    expect(isProtectedPath(pathname)).toBe(true);
  });

  it.each([
    '/',
    '/comercios/la-esquina',
    '/ingresar',
    '/sumar-comercio',
    '/panelista',
    '/perfiles',
  ])('%s es pública', (pathname) => {
    expect(isProtectedPath(pathname)).toBe(false);
  });
});

describe('loginPath', () => {
  it('arma el login con la ruta de vuelta escapada', () => {
    expect(loginPath('/perfil')).toBe('/ingresar?next=%2Fperfil');
    expect(loginPath('/admin/comercios?estado=activos')).toBe(
      '/ingresar?next=%2Fadmin%2Fcomercios%3Festado%3Dactivos',
    );
  });
});

describe('cobertura de las pantallas con sesión (#301)', () => {
  const guarded = appFiles().filter(({ file }) =>
    readFileSync(file, 'utf8').includes('RequireSession'),
  );

  it('las pantallas que montan RequireSession están bajo exactamente los prefijos protegidos', () => {
    // Un piso numérico no detectaría un prefijo de más o de menos; la lista exacta sí.
    const guardedPrefixes = new Set(
      guarded.map(({ urlPath }) => `/${urlPath.split('/')[1] ?? ''}`),
    );
    // `/resenas/nueva` monta `RequireSession` dentro de `ReviewCreateScreen`, no en la página: el
    // texto no aparece en su archivo, así que se suma a mano.
    guardedPrefixes.add('/resenas');
    expect([...guardedPrefixes].sort()).toEqual([...protectedPathPrefixes].sort());
  });

  it.each(guarded.map(({ file, urlPath }) => [relative(appDir, file), urlPath] as const))(
    'app/%s (%s) está cubierta por protectedPathPrefixes',
    (_file, urlPath) => {
      expect(isProtectedPath(urlPath)).toBe(true);
    },
  );

  it('cada prefijo protegido corresponde a una carpeta de app/', () => {
    const topLevel = new Set(appFiles().map(({ urlPath }) => `/${urlPath.split('/')[1] ?? ''}`));
    for (const prefix of protectedPathPrefixes) expect(topLevel).toContain(prefix);
  });

  it('ninguna pantalla pública de app/ queda bajo un prefijo protegido', () => {
    const publicScreens = [
      '/',
      '/ingresar',
      '/registrarse',
      '/sumar-comercio',
      '/demo',
      '/asistente',
    ];
    const existing = new Set(appFiles().map(({ urlPath }) => urlPath));
    for (const path of publicScreens) {
      expect(existing).toContain(path);
      expect(isProtectedPath(path)).toBe(false);
    }
  });
});
