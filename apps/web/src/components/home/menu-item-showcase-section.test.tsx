import { publicMenuItemCatalogResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useState, type ReactNode } from 'react';
import { describe, expect, it } from 'vitest';

import type { MenuItemCatalogFilters } from '@/lib/menu/use-menu-items-catalog';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl } from '../../../test/session';
import { MenuItemShowcaseSection } from './menu-item-showcase-section';

const sampleItem = {
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Milanesa napolitana',
  description: 'Con papas fritas',
  priceCents: 950000,
  photoUrl: null,
  tags: [] as const,
  categoryName: 'Minutas',
  averageScore: 4.7,
  reviewCount: 6,
  isNew: false,
  merchant: {
    id: '22222222-2222-4222-8222-222222222222',
    slug: 'bodegon-centro',
    name: 'Bodegón Centro',
    typeSlug: 'restaurant' as const,
    address: 'Salta 500',
    priceRange: 2 as const,
    logoUrl: null,
    openNow: true,
    featuredReward: null,
  },
};

function Harness() {
  const [filters, setFilters] = useState<MenuItemCatalogFilters>({ sort: 'score' });
  return <MenuItemShowcaseSection embedded filters={filters} onFiltersChange={setFilters} />;
}

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('MenuItemShowcaseSection', () => {
  it('renderiza platos con enlace #plato-<id>, usa la hoja estandarizada de filtros (etiqueta y precio máximo) y pasa axe', async () => {
    const requestedParams: URLSearchParams[] = [];

    server.use(
      http.get(apiUrl('/menu-items'), ({ request }) => {
        const url = new URL(request.url);
        const tag = url.searchParams.get('tag');
        requestedParams.push(new URLSearchParams(url.searchParams));
        if (tag === 'vegan') {
          return HttpResponse.json(
            publicMenuItemCatalogResponseSchema.parse({ items: [], nextCursor: null }),
          );
        }
        return HttpResponse.json(
          publicMenuItemCatalogResponseSchema.parse({ items: [sampleItem], nextCursor: null }),
        );
      }),
    );

    const user = userEvent.setup();
    const { container } = renderWithQuery(<Harness />);

    const heading = await screen.findByRole('heading', { level: 3, name: 'Milanesa napolitana' });
    expect(heading.closest('a')?.getAttribute('href')).toBe(
      `/comercios/bodegon-centro#plato-${sampleItem.id}`,
    );

    await expectNoAxeViolations(container);

    // Abre la hoja estandarizada de filtros de platos.
    await user.click(screen.getByRole('button', { name: 'Filtros' }));
    const sheet = await screen.findByRole('dialog', { name: 'Filtros de platos' });
    await user.click(within(sheet).getByRole('button', { name: 'Vegano' }));
    await user.click(within(sheet).getByRole('button', { name: 'Hasta $10.000' }));
    await user.click(within(sheet).getByRole('button', { name: 'Ver platos' }));

    await screen.findByText('No encontramos platos con esos filtros');
    const combinedRequest = requestedParams.find(
      (params) => params.get('tag') === 'vegan' && params.get('maxPriceCents') === '1000000',
    );
    expect(combinedRequest).toBeDefined();

    // Quita los filtros: vuelve el plato cacheado sin filtros y el contador del botón se limpia.
    screen.getByRole('button', { name: 'Filtros · 2' });
    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    await screen.findByRole('heading', { level: 3, name: 'Milanesa napolitana' });
    screen.getByRole('button', { name: 'Filtros' });
    expect(screen.queryByRole('button', { name: 'Filtros · 2' })).toBeNull();
  });

  it('muestra error con Reintentar cuando falla la consulta de platos', async () => {
    server.use(
      http.get(apiUrl('/menu-items'), () => HttpResponse.json({ title: 'falló' }, { status: 500 })),
    );
    renderWithQuery(<Harness />);
    await screen.findByRole('alert');
    screen.getByText('No pudimos cargar los platos');
    screen.getByRole('button', { name: 'Reintentar' });
  });
});
