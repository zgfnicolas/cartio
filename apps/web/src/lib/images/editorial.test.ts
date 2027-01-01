import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { editorialImage } from './editorial';

const publicDir = join(process.cwd(), 'public');
const names = ['hero-feast', 'stamp-craft', 'merchant-kitchen'] as const;

describe('fotos editoriales', () => {
  it.each(names)('rnf03 %s tiene sus dos tamaños en disco', (name) => {
    const { src, srcSet } = editorialImage(name);
    const paths = srcSet.split(', ').map((entry) => entry.split(' ')[0]!);

    expect(paths).toContain(src);
    for (const path of paths) expect(statSync(join(publicDir, path)).isFile()).toBe(true);
  });

  it('rnf03 ninguna pesa 150 kB o más', () => {
    const directory = join(publicDir, 'images/editorial');
    for (const file of readdirSync(directory)) {
      expect(statSync(join(directory, file)).size, file).toBeLessThan(150_000);
    }
  });
});
