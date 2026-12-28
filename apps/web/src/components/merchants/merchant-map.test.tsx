import { merchantMapResponseSchema } from '@cartio/shared';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import type { ComponentType, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { problem } from '../../../test/api-responses';
import { expectNoAxeViolations } from '../../../test/axe';
import { server } from '../../../test/msw-server';
import { apiUrl, createTab, sessionWrapper } from '../../../test/session';
import type { MerchantFilters } from '@/lib/merchants/filters';
import type { MapBoundsLike } from '@/lib/merchants/map';

type MockBounds = {
  west: number;
  south: number;
  east: number;
  north: number;
};

let currentBounds: MockBounds = {
  west: -58.86,
  south: -27.49,
  east: -58.8,
  north: -27.44,
};
let currentZoom = 14;
const setViewMock = vi.fn<(...args: unknown[]) => void>();
let mapEventHandlers: {
  moveend?: () => void;
  zoomend?: () => void;
  click?: () => void;
} = {};

const invalidateSizeMock = vi.fn<() => void>();
const mapContainerElement = document.createElement('div');

const mockMapInstance = {
  getBounds: (): MapBoundsLike => ({
    getWest: () => currentBounds.west,
    getSouth: () => currentBounds.south,
    getEast: () => currentBounds.east,
    getNorth: () => currentBounds.north,
  }),
  getContainer: () => mapContainerElement,
  getZoom: () => currentZoom,
  invalidateSize: invalidateSizeMock,
  setView: setViewMock,
};

vi.mock('next/dynamic', async () => {
  const mod = await import('./merchant-map-canvas');
  return {
    default: () => mod.MerchantMapCanvas as ComponentType<Record<string, unknown>>,
  };
});

vi.mock('leaflet', () => ({
  default: {
    divIcon: (options: Record<string, unknown>) => options,
  },
}));

vi.mock('react-leaflet', () => ({
  Circle: ({ radius, className }: { radius: number; className?: string }) => (
    <div data-testid="radius-circle" data-radius={String(radius)} className={className} />
  ),
  MapContainer: ({
    children,
    center,
    zoom,
  }: {
    children?: ReactNode;
    center?: [number, number];
    zoom?: number;
  }) => (
    <div
      data-testid="leaflet-map"
      data-center={center ? JSON.stringify(center) : ''}
      data-zoom={zoom !== undefined ? String(zoom) : ''}
    >
      {children}
    </div>
  ),
  TileLayer: ({ url, attribution }: { url: string; attribution?: string }) => (
    <div
      data-testid="tile-layer"
      data-url={url}
      dangerouslySetInnerHTML={attribution ? { __html: attribution } : undefined}
    />
  ),
  Marker: ({
    alt,
    title,
    interactive = true,
    eventHandlers,
  }: {
    alt?: string;
    title?: string;
    interactive?: boolean;
    eventHandlers?: { click?: () => void };
  }) =>
    interactive ? (
      <button
        type="button"
        aria-label={alt ?? title ?? 'Comercio'}
        onClick={() => eventHandlers?.click?.()}
      >
        {title}
      </button>
    ) : (
      <div data-testid="user-location-marker" />
    ),
  useMap: () => mockMapInstance,
  useMapEvents: (handlers: typeof mapEventHandlers) => {
    mapEventHandlers = handlers;
    return mockMapInstance;
  },
}));

vi.mock('react-leaflet-cluster', () => ({
  default: ({ children }: { children?: ReactNode }) => (
    <div data-testid="marker-cluster">{children}</div>
  ),
}));

import { buildClusterIcon, buildPinIcon, safeLogoUrl } from './merchant-map-canvas';
import { MerchantMap, type MerchantMapProps } from './merchant-map';

const pinA = {
  id: '00000000-0000-4000-8000-000000000001',
  slug: 'cafe-sur',
  name: 'Café Sur',
  typeSlug: 'cafe' as const,
  address: 'Junín 1250',
  priceRange: 2,
  logoUrl: null,
  coverUrl: null,
  averageScore: 4.6,
  reviewCount: 38,
  isNew: false,
  openNow: true,
  location: { longitude: -58.8306, latitude: -27.4692 },
};

const pinB = {
  id: '00000000-0000-4000-8000-000000000002',
  slug: 'panaderia-sol',
  name: 'Panadería Sol',
  typeSlug: 'bakery' as const,
  address: 'San Juan 840',
  priceRange: 1,
  logoUrl: null,
  coverUrl: null,
  averageScore: null,
  reviewCount: 1,
  isNew: true,
  openNow: false,
  location: { longitude: -58.834, latitude: -27.471 },
};

const mapResponse = (items: (typeof pinA | typeof pinB)[], truncated = false) =>
  HttpResponse.json(merchantMapResponseSchema.parse({ items, truncated }));

function renderMap(overrides: Partial<MerchantMapProps> = {}) {
  const filters: MerchantFilters = overrides.filters ?? {};
  const props: MerchantMapProps = {
    filters,
    hasActiveFilters: false,
    onClearFilters: vi.fn(),
    userLocation: null,
    canLocate: true,
    isLocating: false,
    onRequestCenterOnUser: vi.fn(),
    selectedMerchantId: null,
    onSelectMerchant: vi.fn(),
    ...overrides,
  };
  const Wrapper = sessionWrapper(createTab());
  return {
    ...render(<MerchantMap {...props} />, { wrapper: Wrapper }),
    props,
  };
}

describe('MerchantMap', () => {
  beforeEach(() => {
    currentBounds = {
      west: -58.86,
      south: -27.49,
      east: -58.8,
      north: -27.44,
    };
    currentZoom = 14;
    setViewMock.mockReset();
    invalidateSizeMock.mockReset();
    mapEventHandlers = {};
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hu03 vuelve a medir el mapa cuando cambia el tamaño de su contenedor y deja de observarlo al desmontar', async () => {
    class FakeResizeObserver {
      static readonly instances: FakeResizeObserver[] = [];
      readonly callback: ResizeObserverCallback;
      readonly observe = vi.fn<(target: Element) => void>();
      readonly unobserve = vi.fn<(target: Element) => void>();
      readonly disconnect = vi.fn<() => void>();

      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
        FakeResizeObserver.instances.push(this);
      }
    }
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    server.use(http.get(apiUrl('/merchants/map'), () => mapResponse([pinA])));

    const view = renderMap();
    await screen.findByRole('button', { name: 'Café Sur' });

    const observer = FakeResizeObserver.instances.at(-1);
    if (!observer) throw new Error('El mapa no creó un ResizeObserver');
    expect(observer.observe).toHaveBeenCalledWith(mapContainerElement);

    invalidateSizeMock.mockClear();
    act(() => {
      observer.callback([], observer);
    });
    expect(invalidateSizeMock).toHaveBeenCalledTimes(1);

    view.unmount();
    expect(observer.disconnect).toHaveBeenCalledTimes(1);
  });

  it('hu03 dibuja el círculo del radio solo con ubicación y ofrece volver a la zona con comercios solo si no hay ninguno', async () => {
    server.use(http.get(apiUrl('/merchants/map'), () => mapResponse([pinA])));

    const withoutLocation = renderMap();
    await screen.findByRole('button', { name: 'Café Sur' });
    expect(screen.queryByTestId('radius-circle')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ver la zona con comercios' })).toBeNull();
    withoutLocation.unmount();

    renderMap({ userLocation: { longitude: -58.82, latitude: -27.46 } });
    await screen.findByRole('button', { name: 'Café Sur' });
    expect(screen.getByTestId('radius-circle').getAttribute('data-radius')).toBe('10000');
    expect(screen.queryByRole('button', { name: 'Ver la zona con comercios' })).toBeNull();
  });

  it('hu03 respeta radiusMeters personalizado en el círculo del mapa', async () => {
    server.use(http.get(apiUrl('/merchants/map'), () => mapResponse([pinA])));

    renderMap({
      userLocation: { longitude: -58.82, latitude: -27.46 },
      radiusMeters: 2000,
    });
    await screen.findByRole('button', { name: 'Café Sur' });
    expect(screen.getByTestId('radius-circle').getAttribute('data-radius')).toBe('2000');
  });

  it('hu03 centra en userLocation, NEXT_PUBLIC_MAP_CENTER o Corrientes y respeta NEXT_PUBLIC_MAP_TILES_URL', async () => {
    server.use(http.get(apiUrl('/merchants/map'), () => mapResponse([pinA])));

    const first = renderMap({
      userLocation: { longitude: -58.82, latitude: -27.46 },
    });
    const mapUser = await screen.findByTestId('leaflet-map');
    expect(mapUser.getAttribute('data-center')).toBe('[-27.46,-58.82]');
    expect(mapUser.getAttribute('data-zoom')).toBe('14');
    expect(screen.getByTestId('tile-layer').getAttribute('data-url')).toBe(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    );
    first.unmount();

    vi.stubEnv('NEXT_PUBLIC_MAP_CENTER', '-34.6037,-58.3816');
    vi.stubEnv('NEXT_PUBLIC_MAP_TILES_URL', 'https://tiles.ejemplo.com/{z}/{x}/{y}.png');
    const second = renderMap();
    const mapEnv = await screen.findByTestId('leaflet-map');
    expect(mapEnv.getAttribute('data-center')).toBe('[-34.6037,-58.3816]');
    expect(screen.getByTestId('tile-layer').getAttribute('data-url')).toBe(
      'https://tiles.ejemplo.com/{z}/{x}/{y}.png',
    );
    second.unmount();

    vi.unstubAllEnvs();
    renderMap();
    const mapDefault = await screen.findByTestId('leaflet-map');
    expect(mapDefault.getAttribute('data-center')).toBe('[-27.4692,-58.8306]');
  });

  it('hu03 carga los comercios del viewport inicial respetando los filtros, muestra atribución OpenStreetMap y pasa axe', async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(apiUrl('/merchants/map'), ({ request }) => {
        requestedUrls.push(request.url);
        return mapResponse([pinA, pinB]);
      }),
    );

    const { container, rerender } = renderMap({
      filters: { type: 'cafe', openNow: true },
      hasActiveFilters: true,
    });

    await screen.findByRole('button', { name: 'Café Sur' });
    screen.getByRole('button', { name: 'Panadería Sol' });

    const parsed = new URL(requestedUrls[0] ?? '');
    expect(parsed.searchParams.get('west')).toBe('-58.86');
    expect(parsed.searchParams.get('south')).toBe('-27.49');
    expect(parsed.searchParams.get('east')).toBe('-58.8');
    expect(parsed.searchParams.get('north')).toBe('-27.44');
    expect(parsed.searchParams.get('type')).toBe('cafe');
    expect(parsed.searchParams.get('openNow')).toBe('true');

    const attributionLink = screen.getByRole('link', { name: 'OpenStreetMap' });
    expect(attributionLink.getAttribute('href')).toBe('https://www.openstreetmap.org/copyright');

    await expectNoAxeViolations(container);

    rerender(
      <MerchantMap
        filters={{ type: 'bakery' }}
        hasActiveFilters
        onClearFilters={vi.fn()}
        userLocation={null}
        canLocate
        isLocating={false}
        onRequestCenterOnUser={vi.fn()}
        selectedMerchantId={null}
        onSelectMerchant={vi.fn()}
      />,
    );

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(2);
    });
    expect(new URL(requestedUrls[1] ?? '').searchParams.get('type')).toBe('bakery');
  });

  it('hu03 agrupa movimientos seguidos con debounce de 250 ms en moveend y zoomend antes de recargar', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const requests: string[] = [];
    server.use(
      http.get(apiUrl('/merchants/map'), ({ request }) => {
        requests.push(request.url);
        return mapResponse(requests.length === 1 ? [pinA] : [pinB]);
      }),
    );

    renderMap();

    await screen.findByRole('button', { name: 'Café Sur' });
    expect(requests).toHaveLength(1);

    currentBounds = {
      west: -58.87,
      south: -27.5,
      east: -58.81,
      north: -27.45,
    };
    act(() => {
      mapEventHandlers.moveend?.();
    });

    currentBounds = {
      west: -58.89,
      south: -27.51,
      east: -58.83,
      north: -27.46,
    };
    act(() => {
      mapEventHandlers.zoomend?.();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
    expect(requests).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60);
    });

    await waitFor(() => {
      expect(requests).toHaveLength(2);
    });
    await screen.findByRole('button', { name: 'Panadería Sol' });

    const secondUrl = new URL(requests[1] ?? '');
    expect(secondUrl.searchParams.get('west')).toBe('-58.89');
    expect(secondUrl.searchParams.get('north')).toBe('-27.46');
  });

  it('hu03 hu05 rn14 rn41 al tocar un marcador muestra la tarjeta con distancia, estado, Ver ficha y Cómo llegar, y cierra con botón, Escape o fondo', async () => {
    server.use(http.get(apiUrl('/merchants/map'), () => mapResponse([pinA, pinB])));

    const user = userEvent.setup({ delay: null });
    const onSelectMerchant = vi.fn();
    const { rerender } = renderMap({
      userLocation: { longitude: -58.8306, latitude: -27.4702 },
      selectedMerchantId: null,
      onSelectMerchant,
    });

    const markerA = await screen.findByRole('button', { name: 'Café Sur' });
    await user.click(markerA);
    expect(onSelectMerchant).toHaveBeenCalledWith(pinA.id);

    rerender(
      <MerchantMap
        filters={{}}
        hasActiveFilters={false}
        onClearFilters={vi.fn()}
        userLocation={{ longitude: -58.8306, latitude: -27.4702 }}
        canLocate
        isLocating={false}
        onRequestCenterOnUser={vi.fn()}
        selectedMerchantId={pinA.id}
        onSelectMerchant={onSelectMerchant}
      />,
    );

    const card = screen.getByRole('region', { name: 'Detalle de Café Sur' });
    expect(within(card).getByText('4,6')).toBeTruthy();
    expect(within(card).getByText('111 m')).toBeTruthy();
    expect(within(card).queryByText('$$')).toBeNull();
    expect(within(card).getByText('Rango de precio: hasta $15.000 por persona')).toBeTruthy();
    expect(
      within(card).getByText('Hasta $15.000 por persona', { ignore: '.sr-only' }),
    ).toBeTruthy();
    expect(within(card).getByText('Abierto ahora')).toBeTruthy();

    const profileLink = within(card).getByRole('link', { name: 'Ver ficha' });
    expect(profileLink.getAttribute('href')).toBe('/comercios/cafe-sur');

    const directionsLink = within(card).getByRole('link', { name: 'Cómo llegar' });
    expect(directionsLink.getAttribute('href')).toBe(
      'https://www.google.com/maps/dir/?api=1&destination=-27.4692%2C-58.8306',
    );
    expect(directionsLink.getAttribute('target')).toBe('_blank');
    expect(directionsLink.getAttribute('rel')).toBe('noopener noreferrer');

    await user.click(within(card).getByRole('button', { name: 'Cerrar tarjeta del comercio' }));
    expect(onSelectMerchant).toHaveBeenCalledWith(null);

    await user.keyboard('{Escape}');
    expect(onSelectMerchant).toHaveBeenCalledTimes(3);

    act(() => {
      mapEventHandlers.click?.();
    });
    expect(onSelectMerchant).toHaveBeenCalledTimes(4);

    rerender(
      <MerchantMap
        filters={{}}
        hasActiveFilters={false}
        onClearFilters={vi.fn()}
        userLocation={null}
        canLocate
        isLocating={false}
        onRequestCenterOnUser={vi.fn()}
        selectedMerchantId={pinB.id}
        onSelectMerchant={onSelectMerchant}
      />,
    );

    const cardB = screen.getByRole('region', { name: 'Detalle de Panadería Sol' });
    expect(within(cardB).getByText('Nuevo')).toBeTruthy();
    expect(within(cardB).getByText('Cerrado')).toBeTruthy();
  });

  it('pausa la consulta si el área supera 1° y avisa si la respuesta viene truncada', async () => {
    let calls = 0;
    server.use(
      http.get(apiUrl('/merchants/map'), () => {
        calls += 1;
        return mapResponse([pinA], true);
      }),
    );

    currentBounds = {
      west: -60.0,
      south: -28.5,
      east: -58.0,
      north: -26.5,
    };

    renderMap();

    await screen.findByText('Acercá el mapa para ver comercios en esta zona.');
    expect(calls).toBe(0);

    currentBounds = {
      west: -58.86,
      south: -27.49,
      east: -58.8,
      north: -27.44,
    };

    act(() => {
      mapEventHandlers.moveend?.();
    });

    await screen.findByText(
      'Mostrando los primeros comercios de esta zona. Acercá el mapa para ver más.',
    );
    expect(calls).toBe(1);
  });

  it('rnf09 centra en el usuario sin guardar ubicación en storage ni enviarla en queries, y respeta reduced-motion y zoom', async () => {
    const requestedUrls: string[] = [];
    server.use(
      http.get(apiUrl('/merchants/map'), ({ request }) => {
        requestedUrls.push(request.url);
        return mapResponse([pinA]);
      }),
    );

    const setItemCalls: unknown[][] = [];
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation((...args) => {
      setItemCalls.push(args);
    });
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }),
    });

    try {
      const user = userEvent.setup({ delay: null });
      const onRequestCenterOnUser = vi.fn();
      const { rerender } = renderMap({
        userLocation: null,
        canLocate: true,
        onRequestCenterOnUser,
      });

      const locateButton = await screen.findByRole('button', { name: 'Centrar en mi ubicación' });
      await user.click(locateButton);
      expect(onRequestCenterOnUser).toHaveBeenCalledTimes(1);

      currentZoom = 16;
      rerender(
        <MerchantMap
          filters={{}}
          hasActiveFilters={false}
          onClearFilters={vi.fn()}
          userLocation={{ longitude: -58.832, latitude: -27.47 }}
          canLocate
          isLocating={false}
          onRequestCenterOnUser={onRequestCenterOnUser}
          selectedMerchantId={null}
          onSelectMerchant={vi.fn()}
        />,
      );

      await waitFor(() => {
        expect(setViewMock).toHaveBeenCalledWith([-27.47, -58.832], 16, { animate: false });
      });
      screen.getByTestId('user-location-marker');
      expect(screen.getByTestId('radius-circle').getAttribute('data-radius')).toBe('10000');

      await user.click(screen.getByRole('button', { name: 'Centrar en mi ubicación' }));
      expect(onRequestCenterOnUser).toHaveBeenCalledTimes(1);
      expect(setViewMock).toHaveBeenCalledTimes(2);

      for (const url of requestedUrls) {
        expect(url).not.toContain('-27.47');
        expect(url).not.toContain('-58.832');
      }
      expect(setItemCalls).toHaveLength(0);
      expect(logSpy).not.toHaveBeenCalled();

      rerender(
        <MerchantMap
          filters={{}}
          hasActiveFilters={false}
          onClearFilters={vi.fn()}
          userLocation={null}
          canLocate={false}
          isLocating={false}
          onRequestCenterOnUser={onRequestCenterOnUser}
          selectedMerchantId={null}
          onSelectMerchant={vi.fn()}
        />,
      );

      expect(screen.queryByRole('button', { name: 'Centrar en mi ubicación' })).toBeNull();
    } finally {
      if (originalMatchMedia) {
        Object.defineProperty(window, 'matchMedia', originalMatchMedia);
      } else {
        Reflect.deleteProperty(window, 'matchMedia');
      }
    }
  });

  it('muestra error con Reintentar y vacío con Limpiar filtros', async () => {
    let attempt = 0;
    server.use(
      http.get(apiUrl('/merchants/map'), () => {
        attempt += 1;
        if (attempt === 1) return problem(500, 'internal_error', { title: 'Error' });
        return mapResponse([]);
      }),
    );

    const user = userEvent.setup({ delay: null });
    const onClearFilters = vi.fn();
    renderMap({
      filters: { type: 'cafe' },
      hasActiveFilters: true,
      onClearFilters,
    });

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No pudimos cargar el mapa');

    await user.click(within(alert).getByRole('button', { name: 'Reintentar' }));
    await screen.findByText('No encontramos comercios en esta zona.');

    await user.click(screen.getByRole('button', { name: 'Ver la zona con comercios' }));
    const lastCall = setViewMock.mock.calls.at(-1);
    expect(lastCall?.[0]).toEqual([-27.4692, -58.8306]);
    expect(lastCall?.[1]).toBe(14);

    await user.click(screen.getByRole('button', { name: 'Limpiar filtros' }));
    expect(onClearFilters).toHaveBeenCalledTimes(1);
  });
});

describe('iconos L.divIcon del mapa (seguridad y accesibilidad)', () => {
  it('escapa HTML en nombres, rechaza URLs inseguras y no genera style inline', async () => {
    expect(safeLogoUrl('javascript:alert(1)')).toBeNull();
    expect(safeLogoUrl('data:text/html,<script>')).toBeNull();
    expect(safeLogoUrl('http://inseguro.test/logo.png')).toBeNull();
    expect(safeLogoUrl('https://cdn.ejemplo.com/logo.png')).toBe(
      'https://cdn.ejemplo.com/logo.png',
    );

    const maliciousPin = {
      ...pinA,
      name: '<img src=x onerror="alert(1)"> & "Sol"',
      logoUrl: 'javascript:alert(1)',
    };
    const pinIcon = buildPinIcon(maliciousPin, true) as unknown as {
      html: string;
      iconSize: [number, number];
    };
    expect(pinIcon.iconSize).toEqual([52, 52]);
    expect(pinIcon.html).not.toContain('<img');
    expect(pinIcon.html).not.toContain('style=');
    expect(pinIcon.html).toContain('bg-orange');
    expect(pinIcon.html).toContain('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(pinIcon.html).toContain(', seleccionado');

    const logoPinIcon = buildPinIcon(
      { ...pinA, logoUrl: 'https://cdn.ejemplo.com/logo.png' },
      true,
    ) as unknown as { html: string };
    expect(logoPinIcon.html).toContain('<img src="https://cdn.ejemplo.com/logo.png"');
    expect(logoPinIcon.html).toContain('p-1');

    const clusterIcon = buildClusterIcon({ getChildCount: () => 4 }) as unknown as {
      html: string;
    };
    expect(clusterIcon.html).not.toContain('style=');
    expect(clusterIcon.html).not.toContain('aria-label=');
    expect(clusterIcon.html).toContain('4 comercios');

    const { container } = render(
      <div>
        <div role="button" tabIndex={0} dangerouslySetInnerHTML={{ __html: pinIcon.html }} />
        <div role="button" tabIndex={0} dangerouslySetInnerHTML={{ __html: clusterIcon.html }} />
      </div>,
    );
    await expectNoAxeViolations(container);
  });
});
