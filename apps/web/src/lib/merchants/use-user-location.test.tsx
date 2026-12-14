import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  GEOLOCATION_FALLBACK_OPTIONS,
  GEOLOCATION_OPTIONS,
  useUserLocation,
} from './use-user-location';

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

function createMockPermissionStatus(initialState: PermissionState) {
  const target = new EventTarget();
  let currentState = initialState;
  Object.defineProperties(target, {
    name: { value: 'geolocation', configurable: true },
    onchange: { value: null, writable: true, configurable: true },
    state: {
      get: () => currentState,
      configurable: true,
    },
  });
  const status = target as unknown as PermissionStatus;

  return {
    status,
    setState(next: PermissionState) {
      currentState = next;
      target.dispatchEvent(new Event('change'));
    },
  };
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

afterEach(() => {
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
  vi.restoreAllMocks();
});

describe('useUserLocation', () => {
  it('inicia en idle sin pedir ubicación al montar', () => {
    const getCurrentPosition = vi.fn();
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    expect(result.current.state).toEqual({ status: 'idle' });
    expect(result.current.permission).toBe('unknown');
    expect(result.current.hasGrantedPermission).toBe(false);
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });

  it('pasa a unsupported cuando el navegador no soporta geolocalización', () => {
    setNavigatorProperty('geolocation', undefined);
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    expect(result.current.state).toEqual({ status: 'unsupported' });
    expect(result.current.hasGrantedPermission).toBe(false);
  });

  it('lee el estado inicial de permissions.query y reacciona al evento change', async () => {
    const getCurrentPosition = vi.fn();
    const permission = createMockPermissionStatus('granted');
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue(permission.status),
    });

    const { result } = renderHook(() => useUserLocation());

    await waitFor(() => expect(result.current.permission).toBe('granted'));
    expect(result.current.hasGrantedPermission).toBe(true);
    expect(getCurrentPosition).not.toHaveBeenCalled();

    act(() => {
      permission.setState('denied');
    });

    expect(result.current.permission).toBe('denied');
    expect(result.current.state).toEqual({ status: 'denied' });

    act(() => {
      permission.setState('prompt');
    });

    expect(result.current.permission).toBe('prompt');
    expect(result.current.state).toEqual({ status: 'idle' });
  });

  it('pasa a denied si permissions.query devuelve denied al montar', async () => {
    const permission = createMockPermissionStatus('denied');
    setNavigatorProperty('geolocation', { getCurrentPosition: vi.fn() });
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue(permission.status),
    });

    const { result } = renderHook(() => useUserLocation());

    await waitFor(() => expect(result.current.state).toEqual({ status: 'denied' }));
    expect(result.current.permission).toBe('denied');
  });

  it('rnf09 pasa a locating y luego a ready redondeando coordenadas sin guardarlas ni loguearlas', () => {
    let onSuccess!: PositionCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      onSuccess = success;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const { result } = renderHook(() => useUserLocation());

    act(() => {
      result.current.requestLocation();
    });

    expect(result.current.state).toEqual({ status: 'locating' });
    expect(getCurrentPosition).toHaveBeenCalledWith(
      expect.any(Function),
      expect.any(Function),
      GEOLOCATION_OPTIONS,
    );

    act(() => {
      onSuccess(createPosition(-58.83412, -27.46927));
    });

    expect(result.current.state).toEqual({
      status: 'ready',
      location: { longitude: -58.834, latitude: -27.469 },
    });
    expect(result.current.hasGrantedPermission).toBe(true);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('maneja errores PERMISSION_DENIED, POSITION_UNAVAILABLE, TIMEOUT y coordenadas inválidas', () => {
    let onSuccess!: PositionCallback;
    let onError!: PositionErrorCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      onSuccess = success;
      if (error) onError = error;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(2)));
    // Primero reintenta con GPS; recién si también falla, muestra el error.
    expect(result.current.state).toEqual({ status: 'locating' });
    act(() => onError(createGeolocationError(2)));
    expect(result.current.state).toEqual({ status: 'error', reason: 'unavailable' });

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(3)));
    act(() => onError(createGeolocationError(3)));
    expect(result.current.state).toEqual({ status: 'error', reason: 'timeout' });

    act(() => result.current.requestLocation());
    act(() => onSuccess(createPosition(Number.NaN, -27.469)));
    expect(result.current.state).toEqual({ status: 'error', reason: 'unavailable' });

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(1)));
    expect(result.current.state).toEqual({ status: 'denied' });
    expect(result.current.permission).toBe('denied');
  });

  it('reintenta con GPS si la ubicación aproximada falla y llega a ready sin mostrar error', () => {
    let onSuccess!: PositionCallback;
    let onError!: PositionErrorCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      onSuccess = success;
      if (error) onError = error;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(2)));

    expect(result.current.state).toEqual({ status: 'locating' });
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(getCurrentPosition).toHaveBeenLastCalledWith(
      expect.any(Function),
      expect.any(Function),
      GEOLOCATION_FALLBACK_OPTIONS,
    );

    act(() => onSuccess(createPosition(-58.83412, -27.46927)));
    expect(result.current.state).toEqual({
      status: 'ready',
      location: { longitude: -58.834, latitude: -27.469 },
    });
  });

  it('no reintenta si el permiso fue denegado', () => {
    let onError!: PositionErrorCallback;
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        if (error) onError = error;
      },
    );
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(1)));

    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(result.current.state).toEqual({ status: 'denied' });
  });

  it('si la ubicación aproximada tarda demasiado, el reintento con GPS la resuelve sin mostrar error', () => {
    let onSuccess!: PositionCallback;
    let onError!: PositionErrorCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      onSuccess = success;
      if (error) onError = error;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(3)));
    expect(result.current.state).toEqual({ status: 'locating' });
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);

    act(() => onSuccess(createPosition(-58.83412, -27.46927)));
    expect(result.current.state).toEqual({
      status: 'ready',
      location: { longitude: -58.834, latitude: -27.469 },
    });
  });

  it('si el permiso se deniega durante el reintento con GPS, pasa a denied y no vuelve a pedir', () => {
    let onError!: PositionErrorCallback;
    const getCurrentPosition = vi.fn(
      (_success: PositionCallback, error?: PositionErrorCallback) => {
        if (error) onError = error;
      },
    );
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => onError(createGeolocationError(2)));
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);

    act(() => onError(createGeolocationError(1)));
    expect(getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(result.current.state).toEqual({ status: 'denied' });
    expect(result.current.permission).toBe('denied');
  });

  it('descarta el resultado del reintento con GPS si mientras tanto se limpió la ubicación (RNF-09)', () => {
    type Call = { success: PositionCallback; error: PositionErrorCallback | undefined };
    const calls: Call[] = [];
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      calls.push({ success, error });
    });
    const callAt = (index: number): Call => {
      const call = calls[index];
      if (!call) throw new Error(`No hubo una llamada ${index} a getCurrentPosition`);
      return call;
    };
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => callAt(0).error?.(createGeolocationError(2)));
    expect(calls).toHaveLength(2);

    act(() => result.current.clearLocation());
    expect(result.current.state).toEqual({ status: 'idle' });

    // El reintento viejo responde tarde: ni la posición ni el error cambian el estado.
    act(() => callAt(1).success(createPosition(-58.834, -27.469)));
    expect(result.current.state).toEqual({ status: 'idle' });
    act(() => callAt(1).error?.(createGeolocationError(2)));
    expect(result.current.state).toEqual({ status: 'idle' });
  });

  it('descarta el reintento de un pedido viejo cuando ya se hizo otro pedido', () => {
    type Call = { success: PositionCallback; error: PositionErrorCallback | undefined };
    const calls: Call[] = [];
    const getCurrentPosition = vi.fn((success: PositionCallback, error?: PositionErrorCallback) => {
      calls.push({ success, error });
    });
    const callAt = (index: number): Call => {
      const call = calls[index];
      if (!call) throw new Error(`No hubo una llamada ${index} a getCurrentPosition`);
      return call;
    };
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    act(() => callAt(0).error?.(createGeolocationError(2)));
    expect(calls).toHaveLength(2);

    // Segundo pedido mientras corre el reintento del primero.
    act(() => result.current.requestLocation());
    expect(calls).toHaveLength(3);

    act(() => callAt(1).success(createPosition(-58.1, -27.1)));
    expect(result.current.state).toEqual({ status: 'locating' });
    act(() => callAt(1).error?.(createGeolocationError(2)));
    expect(result.current.state).toEqual({ status: 'locating' });
    expect(calls).toHaveLength(3);

    act(() => callAt(2).success(createPosition(-58.83412, -27.46927)));
    expect(result.current.state).toEqual({
      status: 'ready',
      location: { longitude: -58.834, latitude: -27.469 },
    });
  });

  it('avisa con el motivo insecure y sin pedir nada cuando la página no es un contexto seguro', () => {
    const getCurrentPosition = vi.fn();
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);
    const secureContext = Object.getOwnPropertyDescriptor(window, 'isSecureContext');
    Object.defineProperty(window, 'isSecureContext', { configurable: true, value: false });

    try {
      const { result } = renderHook(() => useUserLocation());
      act(() => result.current.requestLocation());

      expect(result.current.state).toEqual({ status: 'error', reason: 'insecure' });
      expect(getCurrentPosition).not.toHaveBeenCalled();
    } finally {
      if (secureContext) {
        Object.defineProperty(window, 'isSecureContext', secureContext);
      } else {
        Reflect.deleteProperty(window, 'isSecureContext');
      }
    }
  });

  it('clearLocation limpia la ubicación y descarta pedidos en vuelo', () => {
    let onSuccess!: PositionCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      onSuccess = success;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    expect(result.current.state).toEqual({ status: 'locating' });

    act(() => result.current.clearLocation());
    expect(result.current.state).toEqual({ status: 'idle' });

    act(() => onSuccess(createPosition(-58.834, -27.469)));
    expect(result.current.state).toEqual({ status: 'idle' });
  });

  it('ignora respuestas tardías si el hook se desmonta durante locating', () => {
    let onSuccess!: PositionCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      onSuccess = success;
    });
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', undefined);

    const { result, unmount } = renderHook(() => useUserLocation());

    act(() => result.current.requestLocation());
    expect(result.current.state).toEqual({ status: 'locating' });

    unmount();

    expect(() => onSuccess(createPosition(-58.834, -27.469))).not.toThrow();
  });

  it('limpia la ubicación e invalida pedidos en curso si el permiso vuelve a prompt', async () => {
    let onSuccess!: PositionCallback;
    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      onSuccess = success;
    });
    const permission = createMockPermissionStatus('granted');
    setNavigatorProperty('geolocation', { getCurrentPosition });
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue(permission.status),
    });

    const { result } = renderHook(() => useUserLocation());
    await waitFor(() => expect(result.current.permission).toBe('granted'));

    act(() => result.current.requestLocation());
    act(() => onSuccess(createPosition(-58.834, -27.469)));
    expect(result.current.state.status).toBe('ready');

    act(() => permission.setState('prompt'));
    expect(result.current.permission).toBe('prompt');
    expect(result.current.state).toEqual({ status: 'idle' });

    // También invalida pedidos en curso si pasa a prompt durante locating.
    act(() => result.current.requestLocation());
    expect(result.current.state).toEqual({ status: 'locating' });

    act(() => permission.setState('prompt'));
    expect(result.current.state).toEqual({ status: 'idle' });

    act(() => onSuccess(createPosition(-58.834, -27.469)));
    expect(result.current.state).toEqual({ status: 'idle' });
  });

  it('limpia el listener de permissions al desmontar y tolera rechazo o resolución tardía de permissions.query', async () => {
    const resolvedPermission = createMockPermissionStatus('granted');
    const addSpyResolved = vi.spyOn(resolvedPermission.status, 'addEventListener');
    const removeSpyResolved = vi.spyOn(resolvedPermission.status, 'removeEventListener');
    setNavigatorProperty('geolocation', { getCurrentPosition: vi.fn() });
    setNavigatorProperty('permissions', {
      query: vi.fn().mockResolvedValue(resolvedPermission.status),
    });

    const first = renderHook(() => useUserLocation());
    await waitFor(() => expect(addSpyResolved).toHaveBeenCalledTimes(1));
    first.unmount();
    expect(removeSpyResolved).toHaveBeenCalledTimes(1);

    // Desmontaje mientras permissions.query sigue pendiente: no debe registrar listener al resolver.
    const pendingPermission = createMockPermissionStatus('granted');
    const addSpyPending = vi.spyOn(pendingPermission.status, 'addEventListener');
    const queryGate = Promise.withResolvers<PermissionStatus>();
    setNavigatorProperty('permissions', {
      query: vi.fn().mockReturnValue(queryGate.promise),
    });

    const second = renderHook(() => useUserLocation());
    second.unmount();
    await act(async () => {
      queryGate.resolve(pendingPermission.status);
      await Promise.resolve();
    });
    expect(addSpyPending).not.toHaveBeenCalled();

    // Rechazo de permissions.query: permanece en idle sin errores no controlados.
    setNavigatorProperty('permissions', {
      query: vi.fn().mockRejectedValue(new TypeError('unsupported')),
    });
    const third = renderHook(() => useUserLocation());
    await act(async () => {
      await Promise.resolve();
    });
    expect(third.result.current.permission).toBe('unknown');
    expect(third.result.current.state).toEqual({ status: 'idle' });
  });
});
