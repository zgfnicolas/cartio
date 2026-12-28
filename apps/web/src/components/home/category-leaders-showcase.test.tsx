import { merchantCategoryLeadersResponseSchema } from '@cartio/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl } from '../../../test/session';
import { CategoryLeadersShowcase } from './category-leaders-showcase';

function renderWithQuery(ui: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const twoLeadersPayload = merchantCategoryLeadersResponseSchema.parse({
  categories: [
    { slug: 'restaurant', name: 'Restaurante', activeCount: 5, openCount: 3 },
    { slug: 'cafe', name: 'Cafetería', activeCount: 4, openCount: 2 },
  ],
  leaders: [
    {
      category: { slug: 'restaurant', name: 'Restaurante' },
      merchant: {
        id: '00000000-0000-4000-8000-000000000001',
        slug: 'parrilla-uno',
        name: 'Parrilla Uno',
        typeSlug: 'restaurant',
        address: 'Junín 1290',
        priceRange: 3,
        logoUrl: null,
        coverUrl: 'https://storage.test/parrilla-cover.jpg',
        averageScore: 4.6,
        reviewCount: 21,
        isNew: false,
        openNow: true,
        featuredReward: { name: 'Provoleta', stampCost: 6 },
      },
    },
    {
      category: { slug: 'cafe', name: 'Cafetería' },
      merchant: {
        id: '00000000-0000-4000-8000-000000000002',
        slug: 'cafe-aurora',
        name: 'Café Aurora',
        typeSlug: 'cafe',
        address: 'Junín 1180',
        priceRange: 2,
        logoUrl: null,
        coverUrl: null,
        averageScore: null,
        reviewCount: 1,
        isNew: true,
        openNow: true,
        featuredReward: { name: 'Medialuna', stampCost: 4 },
      },
    },
  ],
  stampsPodium: [],
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('CategoryLeadersShowcase', () => {
  it('rn14 muestra portada real o banner propio, badge Nuevo sin reseñas suficientes, pausa/reanuda y pasa axe', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () => HttpResponse.json(twoLeadersPayload)),
    );

    const user = userEvent.setup();
    const { container } = renderWithQuery(
      <CategoryLeadersShowcase fallbackImage="/images/editorial/hero-feast.jpg" />,
    );

    await screen.findByText('Parrilla Uno');
    screen.getByText('Mejor en Restaurante');
    screen.getByText('(21)');
    const cover = screen.getByRole('img', { name: 'Portada de Parrilla Uno' });
    expect(cover.getAttribute('src')).toBe('https://storage.test/parrilla-cover.jpg');

    const pauseBtn = screen.getByRole('button', { name: 'Pausar' });
    expect(pauseBtn.hasAttribute('aria-pressed')).toBe(false);
    await user.click(pauseBtn);
    screen.getByRole('button', { name: 'Reanudar' });

    await user.click(screen.getByRole('button', { name: 'Cafetería' }));
    await screen.findByText('Mejor en Cafetería');
    screen.getByText('Nuevo');
    expect(screen.queryByRole('img', { name: /Café Aurora/ })).toBeNull();
    expect(screen.getAllByText('CA').length).toBeGreaterThanOrEqual(1);

    await expectNoAxeViolations(container);
  });

  it('rota automáticamente cada 5500 ms cuando no está pausado y muestra fallback si no hay abiertos', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () => HttpResponse.json(twoLeadersPayload)),
    );
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const { unmount } = renderWithQuery(
      <CategoryLeadersShowcase fallbackImage="/images/editorial/hero-feast.jpg" />,
    );
    await screen.findByText('Mejor en Restaurante');
    act(() => {
      vi.advanceTimersByTime(5600);
    });
    screen.getByText('Mejor en Cafetería');
    unmount();

    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () =>
        HttpResponse.json({ categories: [], leaders: [], stampsPodium: [] }),
      ),
    );
    renderWithQuery(
      <CategoryLeadersShowcase
        fallbackImage="/images/editorial/hero-feast.jpg"
        fallbackCaption="Sin abiertos ahora"
      />,
    );
    await screen.findByText('Sin abiertos ahora');
  });
});
