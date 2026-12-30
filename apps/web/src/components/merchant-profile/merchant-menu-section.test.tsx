import { menuResponseSchema } from '@cartio/shared';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { MerchantMenuSection, isItemTopRated } from './merchant-menu-section';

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
    const nav = screen.getByRole('navigation', { name: 'Ir a categoría del menú' });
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

  it('rn14 filtra por búsqueda en descripción, destacados exactos y etiquetas con AND, oculta nav inline y pasa axe', async () => {
    const richMenu = menuResponseSchema.parse({
      merchantId: '00000000-0000-4000-8000-000000000001',
      slug: 'cafe-sur',
      categories: [
        {
          id: '00000000-0000-4000-8000-000000000010',
          name: 'Cafetería',
          sortOrder: 0,
          items: [
            {
              id: '00000000-0000-4000-8000-000000000030',
              categoryId: '00000000-0000-4000-8000-000000000010',
              name: 'Matcha exacto',
              description: 'Con leche de avena',
              priceCents: 450000,
              photoUrl: null,
              tags: ['vegan', 'gluten_free'],
              available: true,
              sortOrder: 0,
              averageScore: 4.5,
              reviewCount: 4,
              isNew: false,
            },
            {
              id: '00000000-0000-4000-8000-000000000031',
              categoryId: '00000000-0000-4000-8000-000000000010',
              name: 'Café borde',
              description: 'Tueste suave',
              priceCents: 350000,
              photoUrl: null,
              tags: ['vegan'],
              available: true,
              sortOrder: 1,
              averageScore: 4.4,
              reviewCount: 5,
              isNew: false,
            },
          ],
        },
        {
          id: '00000000-0000-4000-8000-000000000011',
          name: 'Especiales',
          sortOrder: 1,
          items: [
            {
              id: '00000000-0000-4000-8000-000000000032',
              categoryId: '00000000-0000-4000-8000-000000000011',
              name: 'Tarta agotada',
              description: 'Chocolate intenso',
              priceCents: 500000,
              photoUrl: null,
              tags: ['spicy'],
              available: false,
              sortOrder: 0,
              averageScore: 4.9,
              reviewCount: 10,
              isNew: false,
            },
            {
              id: '00000000-0000-4000-8000-000000000033',
              categoryId: '00000000-0000-4000-8000-000000000011',
              name: 'Té nuevo',
              description: 'Hibisco frío',
              priceCents: 300000,
              photoUrl: null,
              tags: [],
              available: true,
              sortOrder: 1,
              averageScore: null,
              reviewCount: 1,
              isNew: true,
            },
          ],
        },
      ],
    });
    // Defensa en profundidad de RN-14 incluso si llegara un puntaje con isNew: true.
    expect(
      isItemTopRated({
        ...richMenu.categories[1]!.items[1]!,
        averageScore: 5,
        isNew: true,
      }),
    ).toBe(false);
    const user = userEvent.setup();
    const { container } = render(<MerchantMenuSection menu={richMenu} showCategoriesNav={false} />);

    expect(screen.queryByRole('navigation', { name: 'Ir a categoría del menú' })).toBeNull();
    screen.getAllByText('2 platos');

    // Búsqueda con trim(), case-insensitive y por descripción.
    const search = screen.getByRole('searchbox', { name: 'Buscar platos en el menú' });
    await user.type(search, '  AVENA  ');
    screen.getByRole('heading', { level: 3, name: 'Matcha exacto' });
    expect(screen.queryByRole('heading', { level: 3, name: 'Café borde' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 2, name: 'Especiales' })).toBeNull();
    screen.getByText('1 plato');

    await user.click(screen.getByRole('button', { name: 'Limpiar búsqueda' }));
    expect(screen.queryByRole('button', { name: 'Limpiar búsqueda' })).toBeNull();
    expect((search as HTMLInputElement).value).toBe('');
    screen.getByRole('heading', { level: 3, name: 'Café borde' });

    // Destacados (RN-14): 4,5 exacto y disponible sí; 4,4, isNew: true y agotado 4,9 no.
    const featuredButton = screen.getByRole('button', { name: 'Destacados' });
    await user.click(featuredButton);
    expect(featuredButton.getAttribute('aria-pressed')).toBe('true');
    screen.getByRole('heading', { level: 3, name: 'Matcha exacto' });
    expect(screen.queryByRole('heading', { level: 3, name: 'Café borde' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: 'Tarta agotada' })).toBeNull();
    expect(screen.queryByRole('heading', { level: 3, name: 'Té nuevo' })).toBeNull();
    await expectNoAxeViolations(container);
    await user.click(featuredButton);
    expect(featuredButton.getAttribute('aria-pressed')).toBe('false');

    // Combinación AND de etiquetas.
    const veganChip = screen.getByRole('button', { name: 'Vegano' });
    const glutenFreeChip = screen.getByRole('button', { name: 'Sin TACC' });
    await user.click(veganChip);
    screen.getByRole('heading', { level: 3, name: 'Matcha exacto' });
    screen.getByRole('heading', { level: 3, name: 'Café borde' });
    await user.click(glutenFreeChip);
    screen.getByRole('heading', { level: 3, name: 'Matcha exacto' });
    expect(screen.queryByRole('heading', { level: 3, name: 'Café borde' })).toBeNull();

    // Vacío filtrado y limpieza desde el botón del EmptyState.
    await user.click(screen.getByRole('button', { name: 'Picante' }));
    const emptyHeading = await screen.findByRole('heading', {
      level: 2,
      name: 'No encontramos platos con esos filtros',
    });
    await expectNoAxeViolations(container);
    await user.click(
      within(emptyHeading.parentElement!).getByRole('button', { name: 'Limpiar filtros' }),
    );
    screen.getByRole('heading', { level: 3, name: 'Café borde' });
    screen.getByRole('heading', { level: 3, name: 'Té nuevo' });
  });
});
