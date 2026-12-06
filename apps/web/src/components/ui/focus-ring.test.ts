// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

// El foco lo da la regla `:focus-visible` de globals.css (anillo `blue`, que sobrevive a forced
// colors). Quitar el outline en un componente deja al teclado sin foco visible (RNF-05).
const dir = fileURLToPath(new URL('.', import.meta.url));
const sources = readdirSync(dir).filter(
  (name) => name.endsWith('.tsx') && !name.endsWith('.test.tsx'),
);

describe('componentes de ui', () => {
  it('hay componentes que revisar', () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it.each(sources)('%s no quita el outline del foco', (name) => {
    expect(readFileSync(`${dir}${name}`, 'utf8')).not.toMatch(/outline-none/);
  });
});
