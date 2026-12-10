import { favoriteListResponseSchema, merchantListResponseSchema } from '@cartio/shared';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import {
  apiUrl,
  createTab,
  fakeAccessToken,
  sessionWrapper,
  type Tab,
} from '../../../test/session';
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

const listResponse = (items: (typeof merchantA | typeof merchantB)[], nextCursor: string | null) =>
  HttpResponse.json(merchantListResponseSchema.parse({ items, nextCursor }));

function renderDirectory(tab: Tab = createTab()) {
  const result = render(<MerchantsDirectory />, { wrapper: sessionWrapper(tab) });
  return {
    ...result,
    rerenderDirectory: () => result.rerender(<MerchantsDirectory />),
  };
}

const originalObserver = globalThis.IntersectionObserver;

beforeEach(() => {
  currentSearch = '';
  pushMock.mockClear();
});

afterEach(() => {
  globalThis.IntersectionObserver = originalObserver;
  localStorage.clear();
});

const screenTimeout = { timeout: 15_000 };

describe('MerchantsDirectory', screenTimeout, () => {
  it('muestra esqueletos mientras carga y pasa axe', async () => {
    let resolveFetch!: () => void;
    server.use(
      http.get('*/api/v1/merchants', async () => {
        await new Promise<void>((resolve) => {
          resolveFetch = resolve;
        });
        return listResponse([merchantA], null);
      }),
    );

    const { container } = renderDirectory();

    const status = screen.getByRole('status');
    expect(status.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Cargando comercios…');
    await expectNoAxeViolations(container);

    resolveFetch();
    await screen.findByText('Café Sur');
  });

  it('restaura los filtros desde la URL, pagina al llegar al final y pasa axe', async () => {
    currentSearch = 'type=cafe&openNow=true';
    const seenQueries: string[] = [];
    let triggerIntersect: (() => void) | undefined;

    globalThis.IntersectionObserver = class {
      private callback: IntersectionObserverCallback;
      constructor(callback: IntersectionObserverCallback) {
        this.callback = callback;
      }
      observe() {
        triggerIntersect = () =>
          this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this);
      }
      disconnect() {}
      unobserve() {}
      takeRecords() {
        return [];
      }
      root = null;
      rootMargin = '';
      scrollMargin = '';
      thresholds = [];
    };

    server.use(
      http.get('*/api/v1/merchants', ({ request }) => {
        const url = new URL(request.url);
        seenQueries.push(url.search);
        if (url.searchParams.get('cursor') === 'cursor-2') {
          return listResponse([merchantB], null);
        }
        return listResponse([merchantA], 'cursor-2');
      }),
    );

    const { container } = renderDirectory();

    await screen.findByText('Café Sur');
    expect(seenQueries).toEqual(['?type=cafe&openNow=true']);
    expect(screen.getByRole('button', { name: 'Abierto ahora' }).getAttribute('aria-pressed')).toBe(
      'true',
    );

    act(() => {
      triggerIntersect?.();
    });

    await screen.findByText('Panadería Sol');
    screen.getByText('Café Sur');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();

    await expectNoAxeViolations(container);
  });

  it('actualiza la URL al tocar un filtro y vuelve a consultar la API', async () => {
    const seenQueries: string[] = [];
    server.use(
      http.get('*/api/v1/merchants', ({ request }) => {
        const url = new URL(request.url);
        seenQueries.push(url.search);
        return listResponse(
          url.searchParams.get('openNow') === 'true' ? [merchantA] : [merchantA, merchantB],
          null,
        );
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { rerenderDirectory } = renderDirectory();

    await screen.findByText('Panadería Sol');
    await user.click(screen.getByRole('button', { name: 'Abierto ahora' }));

    expect(pushMock).toHaveBeenCalledWith('/?openNow=true', { scroll: false });
    rerenderDirectory();

    await waitFor(() => expect(seenQueries).toEqual(['', '?openNow=true']));
    expect(screen.queryByText('Panadería Sol')).toBeNull();
  });

  it('muestra estado vacío con opción de limpiar filtros y pasa axe', async () => {
    currentSearch = 'type=ice_cream_shop';
    server.use(http.get('*/api/v1/merchants', () => listResponse([], null)));

    const user = userEvent.setup({ delay: null });
    const { container } = renderDirectory();

    await screen.findByText('No encontramos comercios con esos filtros');
    const clearButtons = screen.getAllByRole('button', { name: 'Limpiar filtros' });
    await user.click(clearButtons[clearButtons.length - 1]!);
    expect(pushMock).toHaveBeenCalledWith('/', { scroll: false });

    await expectNoAxeViolations(container);
  });

  it('muestra error en role="alert" con mensaje traducido y permite reintentar', async () => {
    let attempts = 0;
    server.use(
      http.get('*/api/v1/merchants', () => {
        attempts += 1;
        if (attempts === 1) return problem(500, 'internal_error');
        return listResponse([merchantA], null);
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar los comercios');
    expect(alert.textContent).toContain('Algo salió mal de nuestro lado');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await waitFor(() => expect(screen.getByText('Café Sur')).toBeTruthy());
  });

  it('rn22 agrega desde la tarjeta sin navegar a la ficha ni pedir favoritos en la respuesta pública', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente-sin-verificar'));
    const gate = Promise.withResolvers<void>();
    let saved = false;
    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.get(apiUrl('/me/favorites'), () =>
        HttpResponse.json(
          favoriteListResponseSchema.parse({
            items: saved ? [{ ...merchantA, favoritedAt: '2026-12-10T12:00:00.000Z' }] : [],
          }),
        ),
      ),
      http.put(apiUrl(`/me/favorites/${merchantA.id}`), async () => {
        await gate.promise;
        saved = true;
        return new HttpResponse(null, { status: 204 });
      }),
      http.delete(apiUrl(`/me/favorites/${merchantA.id}`), () => {
        saved = false;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const { container } = renderDirectory(tab);
    const button = await screen.findByRole('button', { name: 'Favorito de Café Sur' });
    const link = screen.getByRole('link', { name: /Café Sur/i });
    expect(link.contains(button)).toBe(false);
    expect(button.getAttribute('aria-pressed')).toBe('false');

    await userEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('true'));
    expect(button.getAttribute('aria-busy')).toBe('true');
    expect(pushMock).not.toHaveBeenCalled();
    gate.resolve();
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBeNull());
    await userEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-pressed')).toBe('false'));
    await waitFor(() => expect(button.getAttribute('aria-busy')).toBeNull());
    expect(link.getAttribute('href')).toBe('/comercios/cafe-sur');
    await expectNoAxeViolations(container);
  });

  it('si falla la lectura privada conserva el listado público y deja reintentar', async () => {
    const tab = createTab();
    tab.session.setAccessToken(fakeAccessToken('cliente'));
    let attempts = 0;
    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.get(apiUrl('/me/favorites'), () => {
        attempts++;
        return attempts === 1
          ? problem(500, 'internal_error')
          : HttpResponse.json(favoriteListResponseSchema.parse({ items: [] }));
      }),
    );
    renderDirectory(tab);
    await screen.findByRole('link', { name: /Café Sur/i });
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar tus favoritos');
    expect(screen.getByRole('button', { name: 'Favorito de Café Sur no disponible' })).toBeTruthy();

    await userEvent.click(screen.getByRole('button', { name: 'Reintentar favoritos' }));
    await screen.findByRole('button', { name: 'Favorito de Café Sur' });
    expect(attempts).toBe(2);
  });
});
