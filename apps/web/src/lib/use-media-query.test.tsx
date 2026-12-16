import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useMediaQuery } from './use-media-query';

function Probe() {
  return <p>{useMediaQuery('(min-width: 48rem)') ? 'ancho' : 'angosto'}</p>;
}

function fakeMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  const removeEventListener = vi.fn((_type: string, listener: () => void) => {
    listeners.delete(listener);
  });
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return matches;
    },
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener,
  }));
  return {
    set(value: boolean) {
      matches = value;
      for (const listener of listeners) listener();
    },
    listeners,
    removeEventListener,
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useMediaQuery', () => {
  it('sin matchMedia (jsdom, servidor) asume la pantalla angosta', () => {
    vi.stubGlobal('matchMedia', undefined);
    render(<Probe />);

    expect(screen.getByText('angosto')).toBeTruthy();
  });

  it('arranca con el valor actual y sigue los cambios de la media query', () => {
    const media = fakeMatchMedia(false);
    render(<Probe />);
    expect(screen.getByText('angosto')).toBeTruthy();

    act(() => media.set(true));
    expect(screen.getByText('ancho')).toBeTruthy();
  });

  it('al desmontar deja de escuchar', () => {
    const media = fakeMatchMedia(true);
    const { unmount } = render(<Probe />);
    expect(media.listeners.size).toBe(1);

    unmount();
    expect(media.removeEventListener).toHaveBeenCalled();
    expect(media.listeners.size).toBe(0);
  });
});
