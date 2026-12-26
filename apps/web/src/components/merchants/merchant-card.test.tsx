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
  it('muestra logo, tipo, precio, dirección, abierto ahora, puntuación y enlace a la ficha', async () => {
    const { container } = render(
      <MerchantCard
        merchant={{ ...baseMerchant, logoUrl: 'https://example.com/logo.png' }}
        priority
      />,
    );

    const link = screen.getByRole('link', { name: /Café Sur/i });
    expect(link.getAttribute('href')).toBe('/comercios/cafe-sur');
    screen.getByRole('heading', { level: 2, name: 'Café Sur' });
    const img = container.querySelector('img');
    expect(img?.getAttribute('src')).toBe('https://example.com/logo.png');
    expect(img?.getAttribute('alt')).toBe('');
    expect(img?.getAttribute('loading')).toBe('eager');
    screen.getByText('Cafetería');
    screen.getByText('Av. Corrientes 1234');
    screen.getByText('Abierto ahora');
    screen.getByText('Rango de precio: hasta $15.000 por persona');
    // La referencia en pesos también se ve, no solo la oye el lector de pantalla.
    screen.getByText('Hasta $15.000 por persona', { ignore: '.sr-only' });
    expect(screen.queryByText('$$')).toBeNull();
    expect(link.textContent).toContain('Puntuación 4,5');
    expect(link.textContent).toContain('(12 reseñas)');

    await expectNoAxeViolations(container);
  });

  it('no muestra la portada: la tarjeta es baja aunque el comercio tenga una', () => {
    const { container } = render(<MerchantCard merchant={baseMerchant} />);
    expect(container.querySelector('img')).toBeNull();
  });

  it('el logo carga diferido si no es de las primeras tarjetas', () => {
    const { container } = render(
      <MerchantCard merchant={{ ...baseMerchant, logoUrl: 'https://example.com/logo.png' }} />,
    );
    expect(container.querySelector('img')?.getAttribute('loading')).toBe('lazy');
  });

  it('rn14 muestra "Nuevo" cuando el comercio no tiene puntuación y "Cerrado" si está cerrado', async () => {
    const { container } = render(
      <MerchantCard
        merchant={{
          ...baseMerchant,
          slug: 'panaderia-sol',
          name: 'Panadería del Sol',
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
    // RN-14: "Nuevo" y "Cerrado" llevan sus íconos decorativos.
    expect(screen.getByText('Nuevo').querySelector('svg.lucide-badge-plus')).not.toBeNull();
    expect(screen.getByText('Cerrado').querySelector('svg.lucide-lock')).not.toBeNull();
    expect(screen.getByText('Cerrado').querySelector('svg')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    screen.getByText('Panadería');
    // Sin logo: las iniciales de las dos primeras palabras.
    screen.getByText('PD');
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByText(/Puntuación/)).toBeNull();
    screen.getByText('Rango de precio: hasta $8.000 por persona');

    await expectNoAxeViolations(container);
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

  it('resalta el borde en azul cuando selected es true', () => {
    const { container } = render(<MerchantCard merchant={baseMerchant} selected />);
    const card = container.firstElementChild;
    expect(card?.className).toContain('border-blue');
    expect(card?.className).toContain('ring-blue');
  });

  it('muestra la recompensa destacada en singular y plural y oculta el badge si no hay', async () => {
    const { container, rerender } = render(
      <MerchantCard
        merchant={{ ...baseMerchant, featuredReward: { name: 'Espresso', stampCost: 1 } }}
        titleAs="h3"
      />,
    );

    screen.getByRole('heading', { level: 3, name: 'Café Sur' });
    const singularBadge = screen.getByText('1 sello · Espresso').closest('[data-slot="badge"]');
    expect(singularBadge?.className).toContain('bg-lime');
    expect(singularBadge?.querySelector('svg.lucide-gift')).not.toBeNull();
    await expectNoAxeViolations(container);

    rerender(
      <MerchantCard
        merchant={{
          ...baseMerchant,
          featuredReward: { name: 'Café de especialidad', stampCost: 5 },
        }}
      />,
    );
    screen.getByText('5 sellos · Café de especialidad');
    await expectNoAxeViolations(container);

    rerender(<MerchantCard merchant={{ ...baseMerchant, featuredReward: null }} />);
    expect(screen.queryByText(/sello/)).toBeNull();
  });
});
