import {
  favoriteListResponseSchema,
  merchantListResponseSchema,
  nearbyMerchantsResponseSchema,
} from '@cartio/shared';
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
import { UserLocationProvider, useSharedUserLocation } from '@/lib/merchants/user-location-context';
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

vi.mock('./merchant-map', () => ({
  MerchantMap: ({
    filters,
    selectedMerchantId,
    onSelectMerchant,
    onRequestCenterOnUser,
  }: {
    filters: Record<string, unknown>;
    selectedMerchantId: string | null;
    onSelectMerchant: (id: string | null) => void;
    onRequestCenterOnUser: () => void;
  }) => (
    <section
      aria-label="Mapa de comercios"
      data-filters={JSON.stringify(filters)}
      data-selected={selectedMerchantId ?? ''}
    >
      <button type="button" onClick={() => onSelectMerchant(merchantA.id)}>
        Seleccionar Café Sur en mapa
      </button>
      <button type="button" onClick={onRequestCenterOnUser}>
        Centrar desde mapa
      </button>
    </section>
  ),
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
const originalGeolocationDescriptor = Object.getOwnPropertyDescriptor(
  Navigator.prototype,
  'geolocation',
);
const originalPermissionsDescriptor = Object.getOwnPropertyDescriptor(
  Navigator.prototype,
  'permissions',
);

function setNavigatorProperty(name: 'geolocation' | 'permissions', value: unknown) {
  Object.defineProperty(navigator, name, {
    configurable: true,
    value,
  });
}

function createPosition(longitude: number, latitude: number): GeolocationPosition {
  return {
    coords: {
      longitude,
      latitude,
      accuracy: 25,
      altitude: null,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      toJSON: () => ({}),
    },
    timestamp: Date.now(),
    toJSON: () => ({}),
  };
}

function createGeolocationError(code: number): GeolocationPositionError {
  return {
    code,
    message: 'error',
    PERMISSION_DENIED: 1,
    POSITION_UNAVAILABLE: 2,
    TIMEOUT: 3,
  };
}

function createMockPermissionStatus(state: PermissionState) {
  const target = new EventTarget();
  Object.defineProperties(target, {
    name: { value: 'geolocation', configurable: true },
    onchange: { value: null, writable: true, configurable: true },
    state: { value: state, configurable: true },
  });
  return target as unknown as PermissionStatus;
}

const nearbyResponse = (
  items: ((typeof merchantA | typeof merchantB) & { distanceMeters: number })[],
  nextCursor: string | null,
) => HttpResponse.json(nearbyMerchantsResponseSchema.parse({ items, nextCursor }));

beforeEach(() => {
  currentSearch = '';
  pushMock.mockClear();
});

afterEach(() => {
  globalThis.IntersectionObserver = originalObserver;
  if (originalGeolocationDescriptor) {
    Object.defineProperty(navigator, 'geolocation', originalGeolocationDescriptor);
  } else {
    Reflect.deleteProperty(navigator, 'geolocation');
  }
  if (originalPermissionsDescriptor) {
    Object.defineProperty(navigator, 'permissions', originalPermissionsDescriptor);
  } else {
    Reflect.deleteProperty(navigator, 'permissions');
  }
  localStorage.clear();
  sessionStorage.clear();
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

    const loadingStatus = screen.getByText('Cargando comercios…').closest('[role="status"]');
    expect(loadingStatus?.getAttribute('aria-busy')).toBe('true');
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
    // La API no da el total: con más páginas, el resumen dice "Más de N".
    screen.getByText('Más de 1 comercio · ordenados por puntuación');

    act(() => {
      triggerIntersect?.();
    });

    await screen.findByText('Panadería Sol');
    screen.getByText('Café Sur');
    expect(screen.queryByRole('button', { name: 'Cargar más' })).toBeNull();
    screen.getByText('2 comercios · ordenados por puntuación');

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

  it('rn14 muestra el vacío sin tarjeta, explica la puntuación mínima y limpia los filtros', async () => {
    currentSearch = 'type=ice_cream_shop&minScore=4.5';
    server.use(http.get('*/api/v1/merchants', () => listResponse([], null)));

    const user = userEvent.setup({ delay: null });
    const { container } = renderDirectory();

    const title = await screen.findByRole('heading', {
      level: 2,
      name: 'No encontramos comercios con esos filtros',
    });
    expect(title.closest('[data-slot="empty-state"]')).not.toBeNull();
    expect(title.closest('[data-slot="card"]')).toBeNull();
    screen.getByText(/La puntuación mínima deja afuera a los comercios "Nuevo"/);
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

  it('pide permiso solo al tocar "Cerca tuyo" tras el diálogo y permite cancelar con "Ahora no"', async () => {
    const getCurrentPosition = vi.fn();
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);
    server.use(http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)));

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    expect(getCurrentPosition).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    screen.getByRole('heading', { name: 'Usar tu ubicación aproximada' });
    expect(getCurrentPosition).not.toHaveBeenCalled();
    await expectNoAxeViolations(document.body);

    await user.click(screen.getByRole('button', { name: 'Ahora no' }));
    expect(screen.queryByRole('heading', { name: 'Usar tu ubicación aproximada' })).toBeNull();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Cerca tuyo' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    screen.getByText('Café Sur');
  });

  it('si el permiso ya estaba concedido solicita la ubicación directo sin mostrar el diálogo', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createPosition(-58.83412, -27.46927));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue(createMockPermissionStatus('granted')),
    });

    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), () =>
        nearbyResponse([{ ...merchantB, distanceMeters: 350 }], null),
      ),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));

    expect(screen.queryByRole('heading', { name: 'Usar tu ubicación aproximada' })).toBeNull();
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    await screen.findByText('350 m');
  });

  it('rnf09 ordena por cercanía vía POST con ubicación redondeada, combina filtros, pagina y vuelve a puntaje', async () => {
    currentSearch = 'type=cafe&openNow=true';
    const seenUrls: string[] = [];
    const seenBodies: unknown[] = [];

    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createPosition(-58.83412, -27.46927));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), async ({ request }) => {
        const url = new URL(request.url);
        seenUrls.push(url.search);
        const body = (await request.json()) as { cursor?: string };
        seenBodies.push(body);
        if (body.cursor === 'nearby-2') {
          return nearbyResponse([{ ...merchantA, distanceMeters: 1240 }], null);
        }
        return nearbyResponse([{ ...merchantB, distanceMeters: 350 }], 'nearby-2');
      }),
    );

    const user = userEvent.setup({ delay: null });
    const { container } = renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    await screen.findByText('350 m');
    screen.getByText('Panadería Sol');
    expect(screen.getByRole('status').textContent).toBe('Listado ordenado por cercanía.');
    screen.getByText(/ordenados por distancia$/);
    expect(screen.getByRole('button', { name: 'Cerca tuyo' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
    expect(seenUrls).toEqual(['']);

    await user.click(screen.getByRole('button', { name: 'Cargar más' }));
    await screen.findByText('1,2 km');
    screen.getByText('A 350 metros');
    screen.getByText('A 1,2 kilómetros');
    expect(seenBodies).toEqual([
      {
        location: { longitude: -58.834, latitude: -27.469 },
        radiusMeters: 10_000,
        limit: 20,
        type: 'cafe',
        openNow: true,
      },
      {
        location: { longitude: -58.834, latitude: -27.469 },
        radiusMeters: 10_000,
        limit: 20,
        type: 'cafe',
        openNow: true,
        cursor: 'nearby-2',
      },
    ]);
    expect(pushMock).not.toHaveBeenCalled();

    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await waitFor(() => expect(screen.queryByText('350 m')).toBeNull());
    expect(screen.queryByText('Panadería Sol')).toBeNull();
    screen.getByText('Café Sur');
    expect(screen.getByRole('status').textContent).toBe('Listado ordenado por Puntaje ajustado.');
    expect(screen.getByRole('button', { name: 'Cerca tuyo' }).getAttribute('aria-pressed')).toBe(
      'false',
    );
    expect(screen.getByRole('button', { name: 'Abierto ahora' }).getAttribute('aria-pressed')).toBe(
      'true',
    );
  });

  it('muestra "Ubicando…" mientras busca la posición, permite cancelar y descarta respuesta tardía', async () => {
    let onSuccess!: PositionCallback;
    let nearbyRequests = 0;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      onSuccess = success;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), () => {
        nearbyRequests += 1;
        return nearbyResponse([{ ...merchantB, distanceMeters: 200 }], null);
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    const locatingChip = screen.getByRole('button', { name: 'Ubicando…' });
    expect(locatingChip.getAttribute('aria-busy')).toBe('true');
    screen.getByText('Café Sur');

    await user.click(locatingChip);
    const chipAfterCancel = screen.getByRole('button', { name: 'Cerca tuyo' });
    expect(chipAfterCancel.getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByRole('status').textContent).toBe(
      'Búsqueda de ubicación cancelada. Listado ordenado por Puntaje ajustado.',
    );

    act(() => {
      onSuccess(createPosition(-58.834, -27.469));
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(nearbyRequests).toBe(0);
    expect(screen.queryByText('200 m')).toBeNull();
    screen.getByText('Café Sur');
  });

  it('oculta "Cerca tuyo" al denegar permiso o sin soporte y conserva el listado por puntaje', async () => {
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        error?.(createGeolocationError(1));
      },
    );
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);
    server.use(http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)));

    const user = userEvent.setup({ delay: null });
    const { container, unmount } = renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Cerca tuyo' })).toBeNull());
    expect(screen.getByRole('status').textContent).toContain('Sin permiso de ubicación');
    screen.getByText('Café Sur');
    await expectNoAxeViolations(container);
    unmount();

    setNavigatorProperty('geolocation', undefined);
    renderDirectory();
    await screen.findByText('Café Sur');
    expect(screen.queryByRole('button', { name: 'Cerca tuyo' })).toBeNull();
  });

  it('muestra error transitorio de ubicación en role="alert" con Reintentar sin tapar el listado', async () => {
    let attempts = 0;
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      attempts += 1;
      // Los dos primeros (ubicación aproximada y reintento con GPS) fallan por timeout.
      if (attempts <= 2) {
        error?.(createGeolocationError(3));
        return;
      }
      success(createPosition(-58.834, -27.469));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), () =>
        nearbyResponse([{ ...merchantB, distanceMeters: 180 }], null),
      ),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    const alert = await screen.findByRole('alert');
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(alert.textContent).toContain('No pudimos ubicarte');
    expect(alert.textContent).toContain('Tardamos demasiado en obtener tu ubicación');
    screen.getByText('Café Sur');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('180 m');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('rnf09 avisa en la lista y en el mapa que la ubicación solo anda con HTTPS, sin pedírsela al navegador', async () => {
    const getCurrentPosition = vi.fn();
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);
    server.use(http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)));

    const secureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });

    try {
      const user = userEvent.setup({ delay: null });
      const list = renderDirectory();

      await screen.findByText('Café Sur');
      await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
      await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

      const listAlert = await screen.findByRole('alert');
      expect(listAlert.textContent).toContain('No pudimos ubicarte');
      expect(listAlert.textContent).toContain('HTTPS');
      screen.getByText('Café Sur');
      list.unmount();

      currentSearch = 'view=map';
      renderDirectory();

      await screen.findByRole('region', { name: 'Mapa de comercios' });
      await user.click(screen.getByRole('button', { name: 'Centrar desde mapa' }));
      await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

      const mapAlert = await screen.findByRole('alert');
      expect(mapAlert.textContent).toContain('HTTPS');
      expect(getCurrentPosition).not.toHaveBeenCalled();
    } finally {
      if (secureContext) {
        Object.defineProperty(window, 'isSecureContext', secureContext);
      } else {
        Reflect.deleteProperty(window, 'isSecureContext');
      }
    }
  });

  it('maneja error de API y estado vacío en modo cercanía con salida a todos los comercios', async () => {
    currentSearch = 'type=cafe';
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createPosition(-58.834, -27.469));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    let nearbyAttempts = 0;
    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), () => {
        nearbyAttempts += 1;
        if (nearbyAttempts === 1) return problem(500, 'internal_error');
        return nearbyResponse([], null);
      }),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar los comercios');

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('No encontramos comercios cerca tuyo con esos filtros');
    screen.getAllByRole('button', { name: 'Limpiar filtros' });

    await user.click(screen.getByRole('button', { name: 'Ver todos los comercios' }));
    await screen.findByText('Café Sur');
  });

  it('en modo cercanía sin filtros muestra el estado vacío propio sin botón Limpiar filtros', async () => {
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createPosition(-58.834, -27.469));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), () => nearbyResponse([], null)),
    );

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByText('Café Sur');
    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    await screen.findByText('No encontramos comercios cerca tuyo todavía');
    expect(screen.queryByRole('button', { name: 'Limpiar filtros' })).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Ver todos los comercios' }));
    await screen.findByText('Café Sur');
  });

  it('hu03 permite alternar entre Lista y Mapa conservando filtros en la URL y pasa axe', async () => {
    currentSearch = 'type=cafe';
    server.use(http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)));

    const user = userEvent.setup({ delay: null });
    const { container, rerenderDirectory } = renderDirectory();

    await screen.findByText('Café Sur');
    const listTab = screen.getByRole('tab', { name: 'Lista' });
    const mapTab = screen.getByRole('tab', { name: 'Mapa' });
    expect(listTab.getAttribute('aria-selected')).toBe('true');

    await user.click(mapTab);
    expect(pushMock).toHaveBeenCalledWith('/?type=cafe&view=map', { scroll: false });
    rerenderDirectory();

    const mapSection = await screen.findByRole('region', { name: 'Mapa de comercios' });
    expect(mapSection.dataset.filters).toBe(JSON.stringify({ type: 'cafe' }));
    await expectNoAxeViolations(container);

    await user.click(screen.getByRole('tab', { name: 'Lista' }));
    expect(pushMock).toHaveBeenCalledWith('/?type=cafe', { scroll: false });
    rerenderDirectory();
    await screen.findByText('Café Sur');
  });

  it('hu03 rnf09 al entrar directo con ?view=map no pide el listado y conserva ubicación solo en memoria', async () => {
    currentSearch = 'type=cafe&view=map';
    let listCalls = 0;
    server.use(
      http.get(apiUrl('/merchants'), () => {
        listCalls += 1;
        return listResponse([merchantA], null);
      }),
    );

    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success(createPosition(-58.834, -27.469));
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const user = userEvent.setup({ delay: null });
    renderDirectory();

    await screen.findByRole('region', { name: 'Mapa de comercios' });
    expect(listCalls).toBe(0);

    await user.click(screen.getByRole('button', { name: 'Centrar desde mapa' }));
    await user.click(screen.getByRole('button', { name: 'Activar ubicación' }));

    await user.click(screen.getByRole('tab', { name: 'Lista' }));
    expect(pushMock).toHaveBeenLastCalledWith('/?type=cafe', { scroll: false });
  });

  it('hu03 ofrece el selector Lista | Mapa en el encabezado sin partir la pantalla y cambia de vista limpiamente', async () => {
    server.use(http.get(apiUrl('/merchants'), () => listResponse([merchantA, merchantB], null)));

    const user = userEvent.setup({ delay: null });
    const { container, rerenderDirectory } = renderDirectory();

    await screen.findByText('Café Sur');
    screen.getByRole('heading', { level: 1, name: 'Comercios' });
    expect(screen.queryByRole('region', { name: 'Mapa de comercios' })).toBeNull();

    await user.click(screen.getByRole('tab', { name: 'Mapa' }));
    expect(pushMock).toHaveBeenCalledWith('/?view=map', { scroll: false });
    rerenderDirectory();

    await screen.findByRole('region', { name: 'Mapa de comercios' });
    expect(screen.queryByRole('region', { name: 'Listado de comercios' })).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('rnf09 usa la zona manual y radiusMeters del UserLocationProvider incluso con permiso GPS denegado', async () => {
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue({
        state: 'denied',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    });

    const seenBodies: unknown[] = [];
    server.use(
      http.get(apiUrl('/merchants'), () => listResponse([merchantA], null)),
      http.post(apiUrl('/merchants/nearby'), async ({ request }) => {
        seenBodies.push(await request.json());
        return HttpResponse.json(
          nearbyMerchantsResponseSchema.parse({
            items: [{ ...merchantA, distanceMeters: 300 }],
            nextCursor: null,
          }),
        );
      }),
    );

    function TriggerZone() {
      const { selectZone } = useSharedUserLocation();
      return (
        <button type="button" onClick={() => selectZone('costanera-norte', 2000)}>
          Elegir Costanera Norte
        </button>
      );
    }

    const user = userEvent.setup({ delay: null });
    render(
      <UserLocationProvider>
        <TriggerZone />
        <MerchantsDirectory />
      </UserLocationProvider>,
      { wrapper: sessionWrapper(createTab()) },
    );

    await user.click(screen.getByRole('button', { name: 'Elegir Costanera Norte' }));

    await waitFor(() => {
      expect(seenBodies).toEqual([
        {
          location: { latitude: -27.466, longitude: -58.849 },
          radiusMeters: 2000,
          limit: 20,
        },
      ]);
    });
    expect(screen.getByRole('status').textContent).toContain('Costanera Norte · 2 km');
    expect(screen.queryByText(/Sin permiso de ubicación/)).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cerca tuyo' }));
    await screen.findByText('Café Sur');
    expect(screen.getByRole('status').textContent).toContain('Puntaje ajustado');
  });
});
