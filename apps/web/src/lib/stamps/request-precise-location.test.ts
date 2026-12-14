import { afterEach, describe, expect, it, vi } from 'vitest';

import { requestPreciseLocation } from './request-precise-location';

const originalGeolocation = navigator.geolocation;

afterEach(() => {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: originalGeolocation,
  });
  localStorage.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function makeCoords(overrides: Partial<GeolocationCoordinates> = {}): GeolocationCoordinates {
  return {
    latitude: -34.6037,
    longitude: -58.3816,
    accuracy: 18,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON: () => ({}),
    ...overrides,
  };
}

describe('requestPreciseLocation', () => {
  it('rn04 rnf09 pide ubicación precisa de navigator.geolocation sin persistirla ni loguearla', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const infoSpy = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((success) => {
      success({
        coords: makeCoords(),
        timestamp: 1,
        toJSON: () => ({}),
      });
    });

    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition,
        watchPosition: vi.fn(),
        clearWatch: vi.fn(),
      },
    });

    const result = await requestPreciseLocation();

    expect(result).toEqual({
      ok: true,
      location: { lat: -34.6037, lng: -58.3816, accuracy: 18 },
    });
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 10_000,
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(logSpy).not.toHaveBeenCalled();
    expect(infoSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();
    expect(errorSpy).not.toHaveBeenCalled();
  });

  it('rechaza coordenadas fuera de rango o no finitas como unavailable', async () => {
    const result = await requestPreciseLocation({
      getCurrentPosition: (success) => {
        success({
          coords: makeCoords({ latitude: Number.NaN, accuracy: -5 }),
          timestamp: 1,
          toJSON: () => ({}),
        });
      },
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    });

    expect(result).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('distingue permiso denegado, timeout, indisponible y falta de soporte', async () => {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: undefined,
    });
    expect(await requestPreciseLocation()).toEqual({ ok: false, reason: 'unsupported' });

    const failWith = (code: number) =>
      requestPreciseLocation({
        getCurrentPosition: (_ok, fail) =>
          fail?.({ code, message: '', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }),
        watchPosition: vi.fn(),
        clearWatch: vi.fn(),
      });

    expect(await failWith(1)).toEqual({ ok: false, reason: 'denied' });
    expect(await failWith(2)).toEqual({ ok: false, reason: 'unavailable' });
    expect(await failWith(3)).toEqual({ ok: false, reason: 'timeout' });
  });
});
