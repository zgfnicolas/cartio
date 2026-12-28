import { menuResponseSchema } from '@cartio/shared';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantMenuSection } from './merchant-menu-section';

const sampleMenu = menuResponseSchema.parse({
  merchantId: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  categories: [
    {
      id: '00000000-0000-4000-8000-000000000010',
      name: 'Cafetería',
      sortOrder: 0,
      items: [
        {
          id: '00000000-0000-4000-8000-000000000020',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Flat White',
          description: 'Doble espresso',
          priceCents: 380000,
          photoUrl: null,
          tags: ['vegan'],
          available: true,
          sortOrder: 0,
          averageScore: 4.6,
          reviewCount: 7,
          isNew: false,
        },
        {
          id: '00000000-0000-4000-8000-000000000021',
          categoryId: '00000000-0000-4000-8000-000000000010',
          name: 'Chai Latte',
          description: null,
          priceCents: 410000,
          photoUrl: null,
          tags: ['spicy'],
          available: false,
          sortOrder: 1,
          averageScore: null,
          reviewCount: 2,
          isNew: true,
        },
      ],
    },
  ],
});

describe('MerchantMenuSection', () => {
  it('rn14 muestra Puntuación accesible desde 3 reseñas y "Nuevo" antes, con agotados tachados', async () => {
    const { container } = render(<MerchantMenuSection menu={sampleMenu} />);

    const flatWhite = screen.getByRole('heading', { level: 3, name: 'Flat White' }).closest('li')!;
    expect(flatWhite.querySelector('[data-slot="card"]')?.id).toBe(
      `plato-${sampleMenu.categories[0]!.items[0]!.id}`,
    );
    within(flatWhite).getByText('Destacado');
    expect(flatWhite.textContent).toContain('Puntuación 4,6');
    expect(flatWhite.textContent).toContain('(7 reseñas)');

    const chaiHeading = screen.getByRole('heading', { level: 3, name: 'Chai Latte' });
    expect(chaiHeading.className).toContain('line-through');
    const chai = chaiHeading.closest('li')!;
    expect(within(chai).queryByText('Destacado')).toBeNull();
    const nuevoBadge = within(chai).getByText('Nuevo');
    // El "Nuevo" del producto lleva el mismo ícono decorativo que el del comercio.
    expect(nuevoBadge.querySelector('svg.lucide-badge-plus')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    // Agotado: fondo `sunken`, sin sombra, precio tachado y "Agotado hoy".
    within(chai).getByText('Agotado hoy');
    expect(within(chai).getByText('$ 4.100').className).toContain('line-through');
    const chaiCard = chai.querySelector('[data-slot="card"]')!;
    expect(chaiCard.classList).toContain('bg-sunken');
    expect(chaiCard.classList).toContain('shadow-none');
    // Sin foto: el cuadrado punteado con "Sin foto".
    within(chai).getByText('Sin foto');

    await expectNoAxeViolations(container);
  });

  it('los chips de categorías llevan a su sección, con un h2 por categoría y el pie de precios', () => {
    render(<MerchantMenuSection menu={sampleMenu} />);
    const nav = screen.getByRole('navigation', { name: 'Categorías del menú' });
    const links = within(nav).getAllByRole('link');
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const target = document.getElementById(link.getAttribute('href')!.slice(1));
      expect(target).not.toBeNull();
      within(target!).getByRole('heading', { level: 2, name: link.textContent });
    }
    screen.getByText(
      'Precios en pesos. El menú es para consultar: los pedidos se hacen en el mostrador.',
    );
  });

  it('sin productos muestra el vacío sin tarjeta', () => {
    render(<MerchantMenuSection menu={{ ...sampleMenu, categories: [] }} />);
    screen.getByRole('heading', { level: 2, name: 'Este comercio todavía no cargó su menú' });
  });
});
