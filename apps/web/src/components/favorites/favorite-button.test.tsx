import { favoriteListResponseSchema, type MerchantCard } from '@cartio/shared';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, fakeAccessToken, sessionWrapper } from '../../../test/session';
import { FavoriteButton } from './favorite-button';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const merchant: MerchantCard = {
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
};

afterEach(() => {
  localStorage.clear();
  window.history.replaceState({}, '', '/');
  push.mockClear();
});

describe('FavoriteButton', () => {
  it('al visitante le ofrece iniciar sesión y volver a su URL, sin marcar el comercio', async () => {
    window.history.replaceState({}, '', '/?type=cafe&openNow=true');
    const { container } = render(<FavoriteButton merchant={merchant} />, {
      wrapper: sessionWrapper(createTab()),
    });
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Ingresá para marcar Café Sur como favorito' }),
      ).toBeTruthy(),
    );
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole('button', { name: /Ingresá para marcar Café Sur/ }));
    expect(push).toHaveBeenCalledWith('/ingresar?next=%2F%3Ftype%3Dcafe%26openNow%3Dtrue');
  });

  it('si la API responde que el rol no puede usar favoritos, oculta el control', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('admin'));
    server.use(http.get(apiUrl('/me/favorites'), () => problem(403, 'forbidden')));
    render(<FavoriteButton merchant={merchant} />, { wrapper: sessionWrapper(tab) });

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /Favorito de Café Sur/ })).toBeNull(),
    );
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('con sesión muestra carga, cambia de inmediato y conserva el foco al fallar y reintentar', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente-sin-verificar'));
    const gate = Promise.withResolvers<void>();
    let saved = false;
    let attempt = 0;
    const write = vi.fn(async () => {
      attempt++;
      await gate.promise;
      if (attempt === 1) return problem(404, 'not_found');
      saved = true;
      return new HttpResponse(null, { status: 204 });
    });
    server.use(
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(
          favoriteListResponseSchema.parse({
            items: saved ? [{ ...merchant, favoritedAt: '2026-12-10T12:00:00.000Z' }] : [],
          }),
        ),
      ),
      http.put(apiUrl(`/me/favorites/${merchant.id}`), write),
    );
    const { container } = render(<FavoriteButton merchant={merchant} />, {
      wrapper: sessionWrapper(tab),
    });
    expect(screen.queryByRole('button', { name: `Favorito de ${merchant.name}` })).toBeNull();
    const button = await screen.findByRole('button', { name: `Favorito de ${merchant.name}` });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    // Sin marcar: corazón de trazo, sin relleno de color.
    expect(button.querySelector('svg')?.classList).not.toContain('fill-orange');
    await userEvent.tab();
    expect(document.activeElement).toBe(button);

    await userEvent.keyboard(' ');
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    // Marcado: corazón relleno `orange`; el estado lo dice `aria-pressed`, no el color.
    expect(button.querySelector('svg')?.classList).toContain('fill-orange');
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(document.activeElement).toBe(button);
    gate.resolve();
    await screen.findByRole('alert');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(document.activeElement).toBe(button);
    await expectNoAxeViolations(container);

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
