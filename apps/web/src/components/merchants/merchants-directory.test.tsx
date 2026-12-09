import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { MerchantsDirectory } from './merchants-directory';

let currentSearch = '';
const pushMock = vi.fn((url: string) => {
  const queryIndex = url.indexOf('?');
  currentSearch = queryIndex >= 0 ? url.slice(queryIndex + 1) : '';
});

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(currentSearch),
  useRouter: () => ({ push: pushMock }),
}));

const merchantA = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe' as const,
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
};

const merchantB = {
  id: '00000000-0000-4000-8000-000000000002',
  slug: 'panaderia-sol',
  name: 'Panadería Sol',
  typeSlug: 'bakery' as const,
  address: 'Calle Lavalle 456',
  priceRange: 1,
  logoUrl: null,
  coverUrl: null,
  averageScore: null,
  reviewCount: 1,
  isNew: true,
  openNow: false,
};

function renderDirectory() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MerchantsDirectory />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  currentSearch = '';
  pushMock.mockClear();
});

describe('MerchantsDirectory', () => {
  it('restaura los filtros desde la URL, pagina con "Cargar más" y pasa axe', async () => {
    currentSearch = 'type=cafe&openNow=true';
    const seenQueries: string[] = [];

    server.use(
      http.get('*/api/v1/merchants', ({ request }) => {
        const url = new URL(request.url);
        seenQueries.push(url.search);
        if (url.searchParams.get('cursor') === 'cursor-2') {
          return HttpResponse.json({ items: [merchantB], nextCursor: null });
        }
        return HttpResponse.json({ items: [merchantA], nextCursor: 'cursor-2' });
      }),
    );

    const user = userEvent.setup();
    const { container } = renderDirectory();

    await screen.findByText('Café Sur');
    expect(seenQueries).toEqual(['?type=cafe&openNow=true']);
    expect(screen.getByRole('button', { name: 'Abierto ahora' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByText('Panadería Sol');
    screen.getByText('Café Sur');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('actualiza la URL al tocar un filtro', async () => {
    server.use(
      http.get('*/api/v1/merchants', () =>
        HttpResponse.json({ items: [merchantA], nextCursor: null }),
      ),
    );

    const user = userEvent.setup();
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));

    expect(pushMock).toHaveBeenCalledWith('/?openNow=true', { scroll: false });
  });

  it('muestra estado vacío con opción de limpiar filtros y pasa axe', async () => {
    currentSearch = 'type=ice_cream_shop';
    server.use(
      http.get('*/api/v1/merchants', () => HttpResponse.json({ items: [], nextCursor: null })),
    );

    const user = userEvent.setup();
    const { container } = renderDirectory();

    await screen.findByText('No encontramos comercios con esos filtros');
    const clearButtons = screen.getAllByRole('button', { name: 'Limpiar filtros' });
    await user.click(clearButtons[clearButtons.length - 1]!);
    expect(pushMock).toHaveBeenCalledWith('/', { scroll: false });

    await expectNoAxeViolations(container);
  });

  it('muestra error y permite reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get('*/api/v1/merchants', () => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Error',
              status: 500,
              code: 'internal_error',
            },
            { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        return HttpResponse.json({ items: [merchantA], nextCursor: null });
      }),
    );

    const user = userEvent.setup();
    renderDirectory();

    await screen.findByText('No pudimos cargar los comercios');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('Café Sur')).toBeTruthy());
  });
});
