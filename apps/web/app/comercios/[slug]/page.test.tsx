import { describe, expect, it, vi } from 'vitest';

import { MerchantProfilePrefetch } from '@/components/merchant-profile/merchant-profile-prefetch';

import { findElement } from '../../../test/find-element';
import MerchantPage from './page';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('ficha: cableado del prefetch (#302)', () => {
  it('le pasa el slug de la URL a MerchantProfilePrefetch', async () => {
    const element = findElement(
      await MerchantPage({ params: Promise.resolve({ slug: 'cafe-sur' }) }),
      MerchantProfilePrefetch,
    );

    expect(element?.props.slug).toBe('cafe-sur');
  });

  it('un slug inválido da "no encontrado" sin pedir nada a la API', async () => {
    await expect(
      MerchantPage({ params: Promise.resolve({ slug: 'Mal Slug/..' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
