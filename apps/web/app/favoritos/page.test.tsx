import { favoriteListResponseSchema, type FavoriteMerchant } from '@cartio/shared';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../test/api-responses';
import { expectNoAxeViolations } from '../../test/axe';
import { server } from '../../test/msw-server';
import { apiUrl, createTab, fakeAccessToken, renderWithSession } from '../../test/session';
import FavoritesPage, { metadata } from './page';

const navigation = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => navigation }));

const favoriteCafe: FavoriteMerchant = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe',
  address: 'Av. Corrientes 1234',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.5,
  reviewCount: 12,
  isNew: false,
  openNow: true,
  favoritedAt: '2026-12-10T12:00:00.000Z',
};

function signedInTab() {
  const tab = createTab();
  tab.session.setAccessToken(fakeAccessToken('cliente'));
  return tab;
}

afterEach(() => {
  navigation.push.mockReset();
  navigation.replace.mockReset();
  localStorage.clear();
  history.replaceState(null, '', '/');
});

describe('/favoritos', () => {
  it('tiene título propio y no se indexa', () => {
    expect(metadata.title).toBe('Favoritos · Cartio');
    expect(metadata.robots).toEqual({ index: false });
  });

  it('sin sesión lleva al login y vuelve a /favoritos', async () => {
    history.replaceState(null, '', '/favoritos');
    renderWithSession(<FavoritesPage />);

    await waitFor(() =>
      expect(navigation.replace).toHaveBeenCalledWith('/ingresar?next=%2Ffavoritos'),
    );
    expect(screen.queryByRole('heading', { level: 1, name: 'Favoritos' })).toBeNull();
  });

  it('con sesión y lista vacía explica el primer uso y enlaza al descubrimiento', async () => {
    server.use(
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(favoriteListResponseSchema.parse({ items: [] })),
      ),
    );
    const { container } = renderWithSession(<FavoritesPage />, signedInTab());

    await screen.findByRole('heading', { level: 1, name: 'Favoritos' });
    // V3: vacío sin tarjeta, con "Explorar comercios"; V1: "←" de segundo nivel (`ScreenHeader`).
    screen.getByRole('heading', { level: 2, name: 'Todavía no guardaste comercios' });
    screen.getByText('Tocá el corazón en un comercio para tenerlo a mano acá.');
    expect(screen.getByRole('link', { name: 'Volver' }).getAttribute('href')).toBe('/');
    expect(screen.getByRole('link', { name: 'Explorar comercios' }).getAttribute('href')).toBe(
      '/comercios',
    );
    await expectNoAxeViolations(container);
  });

  it('mientras carga muestra esqueletos accesibles', async () => {
    const gate = Promise.withResolvers<void>();
    server.use(
      http.get(apiUrl('/me/favorites'), async () => {
        await gate.promise;
        return HttpResponse.json(favoriteListResponseSchema.parse({ items: [] }));
      }),
    );
    const { container } = renderWithSession(<FavoritesPage />, signedInTab());

    await screen.findByRole('heading', { level: 1, name: 'Favoritos' });
    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando comercios…');
    await expectNoAxeViolations(container);
    gate.resolve();
  });

  it('si falla la lista muestra el error y deja reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get(apiUrl('/me/favorites'), () => {
        attempts += 1;
        return attempts === 1
          ? problem(500, 'internal_error')
          : HttpResponse.json(favoriteListResponseSchema.parse({ items: [favoriteCafe] }));
      }),
    );
    renderWithSession(<FavoritesPage />, signedInTab());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar tus favoritos');
    expect(alert.textContent).toContain('Algo salió mal de nuestro lado');

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByRole('link', { name: /Café Sur/i });
    expect(attempts).toBe(2);
  });

  it('muestra las tarjetas favoritas con su acceso a la ficha y el estado presionado', async () => {
    server.use(
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(favoriteListResponseSchema.parse({ items: [favoriteCafe] })),
      ),
    );
    const { container } = renderWithSession(<FavoritesPage />, signedInTab());

    const link = await screen.findByRole('link', { name: /Café Sur/i });
    expect(link.getAttribute('href')).toBe('/comercios/cafe-sur');
    const button = screen.getByRole('button', { name: 'Favorito de Café Sur' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(link.contains(button)).toBe(false);
    expect(screen.queryByText('Comercio desactivado')).toBeNull();
    screen.getByText('1 comercio guardado');
    await expectNoAxeViolations(container);
  });

  it('quita en optimista con el teclado, conserva una salida de foco y ante error restaura y deja reintentar', async () => {
    const gate = Promise.withResolvers<void>();
    let saved = true;
    let attempts = 0;
    server.use(
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(favoriteListResponseSchema.parse({ items: saved ? [favoriteCafe] : [] })),
      ),
      http.delete(apiUrl(`/me/favorites/${favoriteCafe.id}`), async () => {
        attempts += 1;
        if (attempts === 1) {
          await gate.promise;
          return problem(500, 'internal_error');
        }
        saved = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = userEvent.setup({ delay: null });
    const { container } = renderWithSession(<FavoritesPage />, signedInTab());
    const button = await screen.findByRole('button', { name: 'Favorito de Café Sur' });

    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Volver' }));
    await user.tab();
    expect(document.activeElement).toBe(screen.getByRole('link', { name: /Café Sur/i }));
    await user.tab();
    expect(document.activeElement).toBe(button);

    await user.keyboard(' ');
    await waitFor(() => expect(screen.queryByRole('link', { name: /Café Sur/i })).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Explorar comercios' }));

    gate.resolve();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cambiar el favorito');
    await screen.findByRole('link', { name: /Café Sur/i });

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: /Café Sur/i })).toBeNull());
    expect(attempts).toBe(2);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
    await expectNoAxeViolations(container);
  });
});
