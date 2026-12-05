import { describe, expect, it } from 'vitest';

import manifest from './manifest';

describe('manifest de la PWA', () => {
  const m = manifest();

  it('se instala como app independiente con alcance en todo el sitio', () => {
    expect(m.display).toBe('standalone');
    expect(m.start_url).toBe('/');
    expect(m.scope).toBe('/');
    expect(m.lang).toBe('es-AR');
  });

  it('trae los íconos de 192 y 512 px y uno maskable', () => {
    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === '192x192' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'any')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.purpose === 'maskable')).toBe(true);
  });
});
