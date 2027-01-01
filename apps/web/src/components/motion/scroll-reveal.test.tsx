import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ScrollReveal } from './scroll-reveal';

const { near, fromTo } = vi.hoisted(() => ({
  near: { callback: () => {} },
  fromTo: vi.fn(),
}));

vi.mock('./on-scroll-near', () => ({
  onScrollNear: (_element: Element, callback: () => void) => {
    near.callback = callback;
    return () => {};
  },
}));

vi.mock('./gsap-client', () => ({
  ensureGsapScrollTrigger: () => true,
  gsap: {
    fromTo,
    matchMedia: () => ({ add: (_query: string, run: () => void) => run(), revert: () => {} }),
  },
}));

function placeAt(top: number) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
}

beforeEach(() => fromTo.mockReset());
afterEach(() => vi.restoreAllMocks());

describe('ScrollReveal', () => {
  it('anima lo que todavía está debajo de la pantalla', async () => {
    placeAt(window.innerHeight + 100);
    render(<ScrollReveal>contenido</ScrollReveal>);

    near.callback();

    await vi.waitFor(() => expect(fromTo).toHaveBeenCalledOnce());
  });

  it('no mueve lo que ya está a la vista', async () => {
    placeAt(10);
    render(<ScrollReveal>contenido</ScrollReveal>);

    near.callback();
    await vi.dynamicImportSettled();

    expect(fromTo).not.toHaveBeenCalled();
  });

  it('no anima si se desmonta antes de que llegue la librería', async () => {
    placeAt(window.innerHeight + 100);
    const view = render(<ScrollReveal>contenido</ScrollReveal>);

    near.callback();
    view.unmount();
    await vi.dynamicImportSettled();

    expect(fromTo).not.toHaveBeenCalled();
  });
});
