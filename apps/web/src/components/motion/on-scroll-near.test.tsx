import { afterEach, describe, expect, it, vi } from 'vitest';

import { onScrollNear } from './on-scroll-near';

type Entry = { isIntersecting: boolean };

function stubBrowser(reducedMotion: boolean) {
  const observed: Array<(entries: Entry[]) => void> = [];
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }));
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: (entries: Entry[]) => void) {
        observed.push(callback);
      }
      observe() {}
      disconnect() {}
    },
  );
  return observed;
}

afterEach(() => vi.unstubAllGlobals());

describe('onScrollNear', () => {
  it('rnf03 no observa hasta que la persona se desplaza y avisa una vez al acercarse', () => {
    const observed = stubBrowser(false);
    const callback = vi.fn();
    const cleanup = onScrollNear(document.body, callback);
    expect(observed).toHaveLength(0);

    window.dispatchEvent(new Event('scroll'));
    window.dispatchEvent(new Event('scroll'));
    expect(observed).toHaveLength(1);
    observed[0]!([{ isIntersecting: false }]);
    expect(callback).not.toHaveBeenCalled();
    observed[0]!([{ isIntersecting: true }]);

    expect(callback).toHaveBeenCalledOnce();
    cleanup();
  });

  it('si la página ya está desplazada observa enseguida', () => {
    const observed = stubBrowser(false);
    vi.stubGlobal('scrollY', 300);

    onScrollNear(document.body, vi.fn())();

    expect(observed).toHaveLength(1);
  });

  it('la limpieza deja de esperar el desplazamiento', () => {
    const observed = stubBrowser(false);
    onScrollNear(document.body, vi.fn())();

    window.dispatchEvent(new Event('scroll'));

    expect(observed).toHaveLength(0);
  });

  it('con "reducir movimiento" no avisa nunca', () => {
    const observed = stubBrowser(true);
    const callback = vi.fn();
    onScrollNear(document.body, callback);

    window.dispatchEvent(new Event('scroll'));

    expect(observed).toHaveLength(0);
    expect(callback).not.toHaveBeenCalled();
  });
});
