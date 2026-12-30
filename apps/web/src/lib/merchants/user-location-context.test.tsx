import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EnsureUserLocationProvider,
  UserLocationProvider,
  useSharedUserLocation,
} from './user-location-context';

const originalGeolocationDescriptor = Object.getOwnPropertyDescriptor(
  Navigator.prototype,
  'geolocation',
);

afterEach(() => {
  vi.restoreAllMocks();
  if (originalGeolocationDescriptor) {
    Object.defineProperty(navigator, 'geolocation', originalGeolocationDescriptor);
  }
});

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

function wrapper({ children }: { children: ReactNode }) {
  return <UserLocationProvider>{children}</UserLocationProvider>;
}

describe('UserLocationProvider', () => {
  it('rnf09 administra zona manual, área de mapa, radio y limpieza solo en memoria sin storage, cookie ni URL', () => {
    const setItemSpy = vi.spyOn(Storage.prototype, 'setItem');
    const { result } = renderHook(() => useSharedUserLocation(), { wrapper });

    expect(result.current.activeLocation).toBeNull();
    expect(result.current.source).toBe('none');
    expect(result.current.areaSummary.fullLabel).toBe('Corrientes · Elegir zona');

    act(() => {
      result.current.selectZone('costanera-norte', 5000);
    });
    expect(result.current.source).toBe('zone');
    expect(result.current.radiusMeters).toBe(5000);
    expect(result.current.areaSummary.fullLabel).toBe('Costanera Norte · 5 km');

    // Un slug inexistente no altera la selección vigente.
    act(() => {
      result.current.selectZone('zona-inventada', 1000);
    });
    expect(result.current.source).toBe('zone');
    expect(result.current.radiusMeters).toBe(5000);

    // Coordenada fina seleccionada en el mapa se redondea siempre a ~100 m (3 decimales).
    act(() => {
      result.current.selectMapArea({ latitude: -27.469456, longitude: -58.834123 }, 1000);
    });
    expect(result.current.source).toBe('map');
    expect(result.current.radiusMeters).toBe(1000);
    expect(result.current.activeLocation).toEqual({ latitude: -27.469, longitude: -58.834 });

    act(() => {
      result.current.setRadiusMeters(2000);
    });
    expect(result.current.radiusMeters).toBe(2000);

    act(() => {
      result.current.clearArea();
    });
    expect(result.current.activeLocation).toBeNull();
    expect(result.current.manualSelection).toBeNull();
    expect(result.current.source).toBe('none');
    expect(result.current.radiusMeters).toBe(10_000);
    expect(result.current.areaSummary.fullLabel).toBe('Corrientes · Elegir zona');

    expect(setItemSpy).not.toHaveBeenCalled();
    expect(document.cookie).toBe('');
    expect(window.location.search).toBe('');
  });

  it('rnf09 conserva la zona manual si el GPS falla y la reemplaza al recibir posición válida', () => {
    let onSuccess: PositionCallback | undefined;
    let onError: PositionErrorCallback | undefined;
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
          onSuccess = success;
          onError = error;
        }),
      },
    });

    const { result } = renderHook(() => useSharedUserLocation(), { wrapper });

    act(() => {
      result.current.selectZone('costanera-norte', 2000);
    });
    act(() => {
      result.current.requestGpsLocation(5000);
    });
    // Mientras busca, se mantiene la zona manual.
    expect(result.current.gps.state.status).toBe('locating');
    expect(result.current.source).toBe('zone');

    // Si falla dos veces (inicial + reintento GPS), la zona manual sigue intacta.
    act(() => {
      onError?.({ code: 2, message: 'unavailable' } as GeolocationPositionError);
      onError?.({ code: 2, message: 'unavailable' } as GeolocationPositionError);
    });
    expect(result.current.source).toBe('zone');
    expect(result.current.radiusMeters).toBe(2000);

    // Un nuevo intento exitoso limpia la zona manual y aplica el radio pedido.
    act(() => {
      result.current.requestGpsLocation(5000);
    });
    act(() => {
      onSuccess?.(createPosition(-58.8364, -27.4677));
    });
    expect(result.current.source).toBe('gps');
    expect(result.current.manualSelection).toBeNull();
    expect(result.current.radiusMeters).toBe(5000);
    expect(result.current.activeLocation).toEqual({ latitude: -27.468, longitude: -58.836 });

    // Elegir zona manual limpia también la coordenada GPS previa en memoria.
    act(() => {
      result.current.selectZone('costanera-sur', 1000);
    });
    expect(result.current.gps.state.status).toBe('idle');
    expect(result.current.source).toBe('zone');
  });

  it('rnf09 limpia zona y GPS al cerrar sesión o cambiar de cuenta', () => {
    let currentProps: { status: 'authenticated' | 'visitor'; userId: string } = {
      status: 'authenticated',
      userId: 'user-1',
    };
    const switching = renderHook(() => useSharedUserLocation(), {
      wrapper: function SwitchableWrapper({ children }: { children: ReactNode }) {
        return (
          <UserLocationProvider
            sessionStatus={currentProps.status}
            sessionUserId={currentProps.userId}
          >
            {children}
          </UserLocationProvider>
        );
      },
    });

    act(() => {
      switching.result.current.selectZone('costanera-norte', 5000);
      switching.result.current.openAreaSelector();
    });
    expect(switching.result.current.areaSummary.shortLabel).toBe('Costanera Norte');
    expect(switching.result.current.areaDialogOpen).toBe(true);

    // Cambio de cuenta: limpia inmediatamente la zona del usuario anterior y cierra el diálogo.
    currentProps = { status: 'authenticated', userId: 'user-2' };
    switching.rerender();
    expect(switching.result.current.activeLocation).toBeNull();
    expect(switching.result.current.source).toBe('none');
    expect(switching.result.current.areaDialogOpen).toBe(false);

    // Cierre de sesión (authenticated -> visitor): vuelve a limpiar zona, GPS y diálogo.
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: { longitude: -58.8348, latitude: -27.4672 } as GeolocationCoordinates,
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    act(() => {
      switching.result.current.requestGpsLocation(2000);
      switching.result.current.setAreaDialogOpen(true);
    });
    expect(switching.result.current.gps.state.status).toBe('ready');
    expect(switching.result.current.areaDialogOpen).toBe(true);

    currentProps = { status: 'visitor', userId: 'user-2' };
    switching.rerender();
    expect(switching.result.current.activeLocation).toBeNull();
    expect(switching.result.current.gps.state.status).toBe('idle');
    expect(switching.result.current.areaDialogOpen).toBe(false);
    expect(switching.result.current.radiusMeters).toBe(10_000);
  });

  it('EnsureUserLocationProvider reutiliza el provider padre cuando existe y crea uno si está aislado', () => {
    const standalone = renderHook(() => useSharedUserLocation(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <EnsureUserLocationProvider>{children}</EnsureUserLocationProvider>
      ),
    });
    expect(standalone.result.current.areaSummary.shortLabel).toBe('Elegir zona');

    let parentRef: ReturnType<typeof useSharedUserLocation> | undefined;
    function CaptureParent() {
      parentRef = useSharedUserLocation();
      return null;
    }

    const nested = renderHook(() => useSharedUserLocation(), {
      wrapper: ({ children }: { children: ReactNode }) => (
        <UserLocationProvider>
          <CaptureParent />
          <EnsureUserLocationProvider>{children}</EnsureUserLocationProvider>
        </UserLocationProvider>
      ),
    });

    act(() => {
      parentRef?.selectZone('peatonal-junin', 1000);
    });
    expect(nested.result.current.areaSummary.fullLabel).toBe('Peatonal Junín · 1 km');
  });

  it('useSharedUserLocation falla con mensaje claro fuera de UserLocationProvider', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => renderHook(() => useSharedUserLocation())).toThrow(/UserLocationProvider/);
  });
});
