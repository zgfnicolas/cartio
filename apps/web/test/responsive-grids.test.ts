import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('..', import.meta.url));

/**
 * Clases con `grid` que definen columnas solo desde un breakpoint (`lg:grid-cols-2`). En celular la
 * columna implícita es `auto` y crece con su contenido: así se desbordó la portada (#444).
 * Límite: solo ve clases escritas en un mismo literal de una línea, no las repartidas en `cn()`.
 */
function gridsWithoutBaseColumns(source: string): string[] {
  return [...source.matchAll(/(['"`])([^'"`\n]*:grid-cols-[^'"`\n]*)\1/g)]
    .map(([, , classes = '']) => classes)
    .filter((classes) => {
      const names = classes.split(/\s+/);
      return names.includes('grid') && !names.some((name) => name.startsWith('grid-cols-'));
    });
}

describe('grillas responsive (#444)', () => {
  it('detecta una grilla sin columnas para celular', () => {
    expect(gridsWithoutBaseColumns('<div className="grid gap-4 lg:grid-cols-2">')).toHaveLength(1);
    expect(
      gridsWithoutBaseColumns('<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">'),
    ).toEqual([]);
  });

  it('rnf05 toda grilla con columnas por breakpoint las define también para el celular', () => {
    const files = globSync(['src/**/*.tsx', 'app/**/*.tsx'], { cwd: root });
    expect(files.length).toBeGreaterThan(100);
    const offenders = files.flatMap((file) =>
      gridsWithoutBaseColumns(readFileSync(`${root}/${file}`, 'utf8')).map(
        (classes) => `${file}: ${classes}`,
      ),
    );
    expect(offenders).toEqual([]);
  });
});
