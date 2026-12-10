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

    const flatWhite = screen.getByRole('heading', { level: 4, name: 'Flat White' }).closest('li')!;
    within(flatWhite).getByLabelText('Puntuación: 4,6 sobre 5, 7 reseñas');
    within(flatWhite).getByText('4,6');
    within(flatWhite).getByText('(7)');

    const chaiHeading = screen.getByRole('heading', { level: 4, name: 'Chai Latte' });
    expect(chaiHeading.className).toContain('line-through');
    const chai = chaiHeading.closest('li')!;
    within(chai).getByText('Nuevo');
    within(chai).getByText('Agotado');

    await expectNoAxeViolations(container);
  });
});
