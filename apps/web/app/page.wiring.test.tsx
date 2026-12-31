import { describe, expect, it, vi } from 'vitest';

import { HomePrefetch } from '@/components/home/home-prefetch';

import { findElement } from '../test/find-element';
import HomePage from './page';

const redirectMock = vi.fn((url: string): never => {
  throw new Error(`redirect:${url}`);
});

vi.mock('next/navigation', () => ({ redirect: (url: string) => redirectMock(url) }));

describe('inicio (#446)', () => {
  it('muestra los destacados que precarga el servidor', async () => {
    const element = await HomePage({ searchParams: Promise.resolve({}) });

    expect(findElement(element, HomePrefetch)).not.toBeNull();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it('manda una URL vieja de la portada al catálogo y conserva los filtros', async () => {
    await expect(
      HomePage({ searchParams: Promise.resolve({ view: 'map', type: 'cafe' }) }),
    ).rejects.toThrow('redirect:/comercios?type=cafe&view=map');
  });
});
