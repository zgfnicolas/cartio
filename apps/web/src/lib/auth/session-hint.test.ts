import { afterEach, describe, expect, it } from 'vitest';

import { createSessionHint } from './session-hint';

afterEach(() => {
  localStorage.clear();
});

describe('marca de sesión', () => {
  it('se guarda en localStorage sin secretos y se borra', () => {
    const hint = createSessionHint();
    expect(hint.has()).toBe(false);

    hint.set();
    expect(localStorage.getItem('cartio:session-hint')).toBe('1');
    expect(hint.has()).toBe(true);

    hint.clear();
    expect(hint.has()).toBe(false);
  });

  it('sin localStorage disponible no falla y no hay marca', () => {
    const hint = createSessionHint(() => {
      throw new DOMException('denegado', 'SecurityError');
    });

    expect(() => hint.set()).not.toThrow();
    expect(() => hint.clear()).not.toThrow();
    expect(hint.has()).toBe(false);
  });
});
