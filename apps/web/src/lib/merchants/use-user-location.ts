'use client';

import { merchantLocationSchema, roundLocationTo100m, type MerchantLocation } from '@cartio/shared';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';

export const GEOLOCATION_OPTIONS: PositionOptions = {
  enableHighAccuracy: false,
  timeout: 10_000,
  maximumAge: 60_000,
};

/** Segundo intento con GPS cuando la ubicación aproximada no está disponible o tarda demasiado. */
export const GEOLOCATION_FALLBACK_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 0,
};

const GEOLOCATION_PERMISSION_DENIED = 1;
const GEOLOCATION_TIMEOUT = 3;

export type LocationErrorReason = 'unavailable' | 'timeout' | 'insecure';

export type UserLocationState =
  | { status: 'idle' }
  | { status: 'locating' }
  | { status: 'ready'; location: MerchantLocation }
  | { status: 'denied' }
  | { status: 'unsupported' }
  | { status: 'error'; reason: LocationErrorReason };

export type UseUserLocationResult = {
  state: UserLocationState;
  permission: PermissionState | 'unknown';
  hasGrantedPermission: boolean;
  requestLocation: () => void;
  clearLocation: () => void;
};

const subscribeEmpty = () => () => undefined;
const getServerGeolocationSupported = () => true;
const getGeolocationSupported = () =>
  typeof navigator !== 'undefined' &&
  typeof navigator.geolocation?.getCurrentPosition === 'function';

/**
 * Maneja la ubicación aproximada del usuario solo en memoria (RNF-09).
 * Nunca pide permiso al montar ni guarda coordenadas en URL, storage o logs.
 */
export function useUserLocation(): UseUserLocationResult {
  const supported = useSyncExternalStore(
    subscribeEmpty,
    getGeolocationSupported,
    getServerGeolocationSupported,
  );
  const [state, setState] = useState<UserLocationState>({ status: 'idle' });
  const [permissionState, setPermissionState] = useState<PermissionState | 'unknown'>('unknown');
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    let active = true;
    let permissionStatus: PermissionStatus | undefined;

    const applyPermissionState = (next: PermissionState) => {
      if (!active || !mountedRef.current) return;
      setPermissionState(next);
      if (next === 'denied') {
        requestIdRef.current += 1;
        setState({ status: 'denied' });
      } else if (next === 'prompt') {
        requestIdRef.current += 1;
        setState((prev) =>
          prev.status === 'ready' || prev.status === 'locating' || prev.status === 'denied'
            ? { status: 'idle' }
            : prev,
        );
      } else {
        setState((prev) => (prev.status === 'denied' ? { status: 'idle' } : prev));
      }
    };

    const handlePermissionChange = () => {
      if (permissionStatus) applyPermissionState(permissionStatus.state);
    };

    if (supported && typeof navigator !== 'undefined' && navigator.permissions?.query) {
      void navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (!active || !mountedRef.current) return;
          permissionStatus = status;
          applyPermissionState(status.state);
          status.addEventListener('change', handlePermissionChange);
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      mountedRef.current = false;
      requestIdRef.current += 1;
      permissionStatus?.removeEventListener('change', handlePermissionChange);
    };
  }, [supported]);

  const requestLocation = useCallback(() => {
    if (!getGeolocationSupported()) {
      setState({ status: 'unsupported' });
      return;
    }

    // Los navegadores solo dan la ubicación en HTTPS (o localhost): en HTTP por IP de la red local
    // fallaría en silencio, así que lo avisamos con su propio motivo.
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      setState({ status: 'error', reason: 'insecure' });
      return;
    }

    const requestId = ++requestIdRef.current;
    setState({ status: 'locating' });

    const handleSuccess: PositionCallback = (position) => {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      const parsed = merchantLocationSchema.safeParse({
        longitude: position.coords.longitude,
        latitude: position.coords.latitude,
      });
      if (!parsed.success) {
        setState({ status: 'error', reason: 'unavailable' });
        return;
      }

      setPermissionState('granted');
      setState({ status: 'ready', location: roundLocationTo100m(parsed.data) });
    };

    const handleError = (error: GeolocationPositionError, canRetry: boolean) => {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      if (error.code === GEOLOCATION_PERMISSION_DENIED) {
        setPermissionState('denied');
        setState({ status: 'denied' });
        return;
      }

      // Muchas PC sin GPS fallan con la ubicación aproximada: reintentamos una vez con GPS.
      if (canRetry) {
        navigator.geolocation.getCurrentPosition(
          handleSuccess,
          (retryError) => handleError(retryError, false),
          GEOLOCATION_FALLBACK_OPTIONS,
        );
        return;
      }

      setState({
        status: 'error',
        reason: error.code === GEOLOCATION_TIMEOUT ? 'timeout' : 'unavailable',
      });
    };

    navigator.geolocation.getCurrentPosition(
      handleSuccess,
      (error) => handleError(error, true),
      GEOLOCATION_OPTIONS,
    );
  }, []);

  const clearLocation = useCallback(() => {
    requestIdRef.current += 1;
    setState((prev) =>
      prev.status === 'denied' || prev.status === 'unsupported' ? prev : { status: 'idle' },
    );
  }, []);

  const effectiveState: UserLocationState = !supported
    ? { status: 'unsupported' }
    : permissionState === 'denied'
      ? { status: 'denied' }
      : state;

  return {
    state: effectiveState,
    permission: permissionState,
    hasGrantedPermission: supported && permissionState === 'granted',
    requestLocation,
    clearLocation,
  };
}
