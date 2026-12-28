import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AreaPickerCanvas } from './area-picker-canvas';

const setViewMock = vi.fn<(...args: unknown[]) => void>();
const invalidateSizeMock = vi.fn<() => void>();
let lastDivIconOptions: { html?: string; className?: string } | undefined;
let mapHandlers: {
  click?: (event: { latlng: { lat: number; lng: number } }) => void;
} = {};
let markerHandlers: {
  dragend?: (event: { target: { getLatLng: () => { lat: number; lng: number } } }) => void;
} = {};

const mapContainer = document.createElement('div');
const mockMap = {
  getContainer: () => mapContainer,
  setView: setViewMock,
  invalidateSize: invalidateSizeMock,
  wrapLatLng: (latlng: { lat: number; lng: number }) => latlng,
};

vi.mock('leaflet', () => ({
  default: {
    divIcon: (options: { html?: string; className?: string }) => {
      lastDivIconOptions = options;
      return options;
    },
  },
}));

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children, zoom }: { children?: React.ReactNode; zoom?: number }) => (
    <div data-testid="area-map" data-zoom={zoom !== undefined ? String(zoom) : ''}>
      {children}
    </div>
  ),
  TileLayer: ({ url }: { url: string }) => <div data-testid="area-tile-layer" data-url={url} />,
  Circle: ({ radius, className }: { radius: number; className?: string }) => (
    <div data-testid="area-circle" data-radius={String(radius)} className={className} />
  ),
  Marker: ({ eventHandlers }: { eventHandlers?: typeof markerHandlers }) => {
    markerHandlers = eventHandlers ?? {};
    return <div data-testid="area-marker" />;
  },
  useMap: () => mockMap,
  useMapEvents: (handlers: typeof mapHandlers) => {
    mapHandlers = handlers;
  },
}));

const originalResizeObserver = globalThis.ResizeObserver;
const originalMatchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');

beforeEach(() => {
  setViewMock.mockReset();
  invalidateSizeMock.mockReset();
  lastDivIconOptions = undefined;
  mapHandlers = {};
  markerHandlers = {};
});

afterEach(() => {
  globalThis.ResizeObserver = originalResizeObserver;
  if (originalMatchMediaDescriptor) {
    Object.defineProperty(window, 'matchMedia', originalMatchMediaDescriptor);
  } else {
    Reflect.deleteProperty(window, 'matchMedia');
  }
});

describe('AreaPickerCanvas', () => {
  it('dibuja círculo con clase CSS sin style inline (CSP #185), usa ResizeObserver y desconecta al desmontar', () => {
    const disconnect = vi.fn();
    let resizeCallback: (() => void) | undefined;
    globalThis.ResizeObserver = vi.fn(function (this: ResizeObserver, cb: ResizeObserverCallback) {
      resizeCallback = () => cb([], this);
      this.observe = vi.fn();
      this.unobserve = vi.fn();
      this.disconnect = disconnect;
    }) as unknown as typeof ResizeObserver;

    const view = render(
      <AreaPickerCanvas
        center={{ latitude: -27.468, longitude: -58.836 }}
        radiusMeters={2000}
        recenterSeq={0}
        onSelectLocation={vi.fn()}
      />,
    );

    const circle = screen.getByTestId('area-circle');
    expect(circle.getAttribute('data-radius')).toBe('2000');
    expect(circle.className).toContain('cartio-map-radius');
    expect(lastDivIconOptions?.className).toBe('cartio-map-pin');
    expect(lastDivIconOptions?.html).not.toContain('style=');
    expect(screen.getByTestId('area-map').getAttribute('data-zoom')).toBe('13');

    resizeCallback?.();
    expect(invalidateSizeMock).toHaveBeenCalled();

    view.unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it('rnf09 normaliza y redondea a ~100 m al hacer click o arrastrar el marcador', () => {
    const onSelectLocation = vi.fn();
    render(
      <AreaPickerCanvas
        center={{ latitude: -27.468, longitude: -58.836 }}
        radiusMeters={1000}
        recenterSeq={0}
        onSelectLocation={onSelectLocation}
      />,
    );

    act(() => {
      mapHandlers.click?.({ latlng: { lat: -27.469456, lng: -58.834123 } });
    });
    expect(onSelectLocation).toHaveBeenLastCalledWith({ latitude: -27.469, longitude: -58.834 });

    // Wrap de longitud > 180 y clamp de latitud < -90.
    act(() => {
      markerHandlers.dragend?.({
        target: { getLatLng: () => ({ lat: -95.2, lng: 185.1234 }) },
      });
    });
    expect(onSelectLocation).toHaveBeenLastCalledWith({ latitude: -90, longitude: -174.877 });
  });

  it('ajusta el zoom según el radio y respeta prefers-reduced-motion al recentrar', () => {
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });

    const { rerender } = render(
      <AreaPickerCanvas
        center={{ latitude: -27.468, longitude: -58.836 }}
        radiusMeters={5000}
        recenterSeq={0}
        onSelectLocation={vi.fn()}
      />,
    );
    expect(setViewMock).toHaveBeenLastCalledWith([-27.468, -58.836], 12, { animate: false });

    rerender(
      <AreaPickerCanvas
        center={{ latitude: -27.466, longitude: -58.849 }}
        radiusMeters={10000}
        recenterSeq={1}
        onSelectLocation={vi.fn()}
      />,
    );
    expect(setViewMock).toHaveBeenLastCalledWith([-27.466, -58.849], 11, { animate: false });
  });
});
