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

const removesOutline = /\boutline-(none|hidden|0|transparent)\b|\[outline:\s*none\]/;

describe('componentes de ui', () => {
  it('hay componentes que revisar', () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it.each([
    'outline-none',
    'focus:outline-none',
    'outline-hidden',
    'outline-0',
    'outline-transparent',
  ])('rnf05 la regla detecta %s', (utility) => {
    expect(removesOutline.test(`rounded-md ${utility} p-2`)).toBe(true);
  });

  it.each(['outline-offset-2', 'outline-2', 'focus-visible:shadow-sm', 'min-h-11 border-2'])(
    'rnf05 la regla deja pasar %s',
    (utility) => {
      expect(removesOutline.test(`rounded-md ${utility} p-2`)).toBe(false);
    },
  );

  it.each(sources)('rnf05 %s no quita el outline del foco', (name) => {
    expect(readFileSync(`${dir}${name}`, 'utf8')).not.toMatch(removesOutline);
  });
});
