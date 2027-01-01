// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Los módulos que leen `API_ORIGIN` y `PROXY_SECRET` son solo de servidor (ADR 0014, #302): si un
// archivo `'use client'` los importara, el bundle del navegador los arrastraría. Next no lo impide
// y el paquete `server-only` no está instalado, así que lo verifica este test.

const root = fileURLToPath(new URL('../../..', import.meta.url));
const serverOnlyModules = [
  'server-api',
  'client-ip',
  'prefetch-merchants',
  'prefetch-merchant-profile',
  'merchants-prefetch',
  'merchant-profile-prefetch',
  'list-merchant-slugs',
  'merchant-profile/metadata',
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === 'node_modules' || name === '.next') return [];
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

const files = [...sourceFiles(join(root, 'src')), ...sourceFiles(join(root, 'app'))].map(
  (path) => ({ path: relative(root, path), source: readFileSync(path, 'utf8') }),
);

const isClientFile = (source: string) =>
  /^\s*(?:\/\/.*\n|\/\*[\s\S]*?\*\/\s*)*['"]use client['"]/.test(source);

describe('módulos de servidor (#302)', () => {
  it('encuentra los archivos del proyecto', () => {
    expect(files.length).toBeGreaterThan(0);
    expect(files.some(({ path }) => path.endsWith('server-api.ts'))).toBe(true);
  });

  it.each(serverOnlyModules)('ningún archivo "use client" importa %s', (moduleName) => {
    const offenders = files
      .filter(({ source }) => isClientFile(source))
      .filter(({ source }) =>
        new RegExp(`(?:from\\s+|import\\(\\s*)['"][^'"]*/${moduleName}['"]`).test(source),
      )
      .map(({ path }) => path);

    expect(offenders).toEqual([]);
  });

  it('un archivo "use client" se reconoce aunque lleve comentarios antes', () => {
    expect(isClientFile("// nota\n'use client';\nimport x from 'y';")).toBe(true);
    expect(isClientFile("import x from 'y';\n")).toBe(false);
  });
});
