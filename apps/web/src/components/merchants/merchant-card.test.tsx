import type { MerchantCard as MerchantCardData } from '@cartio/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantCard } from './merchant-card';

const baseMerchant: MerchantCardData = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: 'https://example.com/cafe-sur.jpg',
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
};

describe('MerchantCard', () => {
  it('muestra puntuación, rango de precio, abierto ahora y enlace a la ficha', async () => {
    const { container } = render(<MerchantCard merchant={baseMerchant} priority />);

    const link = screen.getByRole('link', { name: /Café Sur/i });
    expect(link.getAttribute('href')).toBe('/comercios/cafe-sur');
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/cafe-sur.jpg');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('loading')).toBe('eager');
    screen.getByText('Cafetería');
    screen.getByText('4,5');
    screen.getByText('(12)');
    screen.getByText('Abierto ahora');
    expect(screen.getByLabelText('Rango de precio: 2 de 4').textContent).toBe('$$');

    await expectNoAxeViolations(container);
  });

  it('rn14 muestra "Nuevo" cuando el comercio no tiene puntuación y "Cerrado" si está cerrado', async () => {
    const { container } = render(
      <MerchantCard
        merchant={{
          ...baseMerchant,
          slug: 'panaderia-sol',
          name: 'Panadería Sol',
          typeSlug: 'bakery',
          coverUrl: null,
          averageScore: null,
          reviewCount: 2,
          isNew: true,
          openNow: false,
          priceRange: 1,
        }}
      />,
    );

    screen.getByText('Nuevo');
    screen.getByText('Cerrado');
    screen.getByText('Panadería');
    screen.getByText('P');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByLabelText('Rango de precio: 1 de 4').textContent).toBe('$');

    await expectNoAxeViolations(container);
  });

  it('usa logoUrl con carga diferida cuando falta coverUrl', () => {
    const { container } = render(
      <MerchantCard
        merchant={{
          ...baseMerchant,
          coverUrl: null,
          logoUrl: 'https://example.com/logo.png',
        }}
      />,
    );

    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/logo.png');
    expect(img?.getAttribute('loading')).toBe('lazy');
  });

  it('tiene acciones separadas: el botón no está dentro del enlace a la ficha', async () => {
    const onFavorite = vi.fn();
    const { container } = render(
      <MerchantCard
        merchant={baseMerchant}
        favoriteAction={
          <button type="button" onClick={onFavorite}>
            Favorito de Café Sur
          </button>
        }
      />,
    );
    const link = screen.getByRole('link', { name: /Café Sur/i });
    const button = screen.getByRole('button', { name: 'Favorito de Café Sur' });
    expect(link.contains(button)).toBe(false);
    await userEvent.click(button);
    expect(onFavorite).toHaveBeenCalledTimes(1);
    expect(link.getAttribute('href')).toBe('/comercios/cafe-sur');
    await expectNoAxeViolations(container);
  });

  it('muestra la distancia en metros o kilómetros cuando recibe distanceMeters y pasa axe', async () => {
    const { container, rerender } = render(
      <MerchantCard merchant={baseMerchant} distanceMeters={350} />,
    );

    screen.getByText('350 m');
    screen.getByText('A 350 metros');
    await expectNoAxeViolations(container);

    rerender(<MerchantCard merchant={baseMerchant} distanceMeters={0} />);
    screen.getByText('0 m');
    screen.getByText('A 0 metros');

    rerender(<MerchantCard merchant={baseMerchant} distanceMeters={1240} />);
    screen.getByText('1,2 km');
    screen.getByText('A 1,2 kilómetros');
    await expectNoAxeViolations(container);

    rerender(<MerchantCard merchant={baseMerchant} />);
    expect(screen.queryByText('1,2 km')).toBeNull();
    expect(screen.queryByText('A 1,2 kilómetros')).toBeNull();
  });
});
