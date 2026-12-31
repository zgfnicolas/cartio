import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, flushSession, renderWithSession } from '../../../test/session';
import { MenuItemsCatalog } from './menu-items-catalog';

const pushMock = vi.fn();
let currentSearch = '';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(currentSearch),
  usePathname: () => '/platos',
  useRouter: () => ({ push: pushMock }),
}));

const requests: string[] = [];

beforeEach(() => {
  currentSearch = '';
  pushMock.mockReset();
  requests.length = 0;
  server.use(
    http.get(apiUrl('/menu-items'), ({ request }) => {
      requests.push(new URL(request.url).search);
      return HttpResponse.json({ items: [], nextCursor: null });
    }),
    http.get(apiUrl('/merchants/category-leaders'), () =>
      HttpResponse.json({ categories: [], leaders: [], stampsPodium: [] }),
    ),
  );
});

describe('MenuItemsCatalog', () => {
  it('pide a la API los filtros de la URL, marca "Platos" como página actual y pasa axe', async () => {
    currentSearch = 'openNow=true&tag=vegan';
    const { container } = renderWithSession(<MenuItemsCatalog />);

    await screen.findByText('No encontramos platos con esos filtros');
    screen.getByRole('heading', { level: 1, name: 'Platos' });
    expect(requests).toEqual(['?tag=vegan&openNow=true&limit=9']);
    expect(screen.getByRole('link', { name: 'Platos' }).getAttribute('aria-current')).toBe('page');
    await expectNoAxeViolations(container);
    await flushSession();
  });

  it('escribe en la URL el filtro elegido y la búsqueda', async () => {
    const user = userEvent.setup();
    renderWithSession(<MenuItemsCatalog />);

    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));
    expect(pushMock).toHaveBeenLastCalledWith('/platos?openNow=true', { scroll: false });

    await user.type(screen.getByRole('searchbox'), 'flan{Enter}');
    expect(pushMock).toHaveBeenLastCalledWith('/platos?q=flan', { scroll: false });
    await flushSession();
  });

  it('el selector enlaza los dos catálogos', async () => {
    renderWithSession(<MenuItemsCatalog />);

    const nav = screen.getByRole('navigation', { name: 'Catálogos' });
    expect(
      within(nav)
        .getAllByRole('link')
        .map((link) => [link.textContent, link.getAttribute('href')]),
    ).toEqual([
      ['Comercios', '/comercios'],
      ['Platos', '/platos'],
    ]);
    await flushSession();
  });

  it('ofrece los tipos de comercio de la base', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () =>
        HttpResponse.json({
          categories: [{ slug: 'cafe', name: 'Café de la base', activeCount: 1, openCount: 1 }],
          leaders: [],
          stampsPodium: [],
        }),
      ),
    );
    renderWithSession(<MenuItemsCatalog />);

    await screen.findByRole('button', { name: 'Café de la base' });
    await flushSession();
  });

  it('si fallan los tipos usa los de respaldo', async () => {
    server.use(
      http.get(apiUrl('/merchants/category-leaders'), () => new HttpResponse('', { status: 500 })),
    );
    renderWithSession(<MenuItemsCatalog />);

    screen.getByRole('button', { name: 'Restaurante' });
    screen.getByRole('button', { name: 'Panadería' });
    await flushSession();
  });
});
