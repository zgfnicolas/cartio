'use client';

import {
  NEARBY_DEFAULT_RADIUS_METERS,
  roundLocationTo100m,
  type MerchantLocation,
} from '@cartio/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { useOptionalSession, type SessionStatus } from '@/lib/auth/session-provider';

import {
  DEFAULT_MANUAL_AREA_RADIUS_METERS,
  describeApproximateArea,
  findCorrientesZone,
  type ApproximateAreaSummary,
  type AreaSelectionSource,
} from './corrientes-zones';
import { useUserLocation, type UseUserLocationResult } from './use-user-location';

export type ManualAreaSelection = {
  location: MerchantLocation;
  source: 'zone' | 'map';
  zoneSlug?: string | undefined;
};

export type SharedUserLocationValue = {
  gps: UseUserLocationResult;
  manualSelection: ManualAreaSelection | null;
  activeLocation: MerchantLocation | null;
  source: AreaSelectionSource;
  radiusMeters: number;
  areaSummary: ApproximateAreaSummary;
  areaDialogOpen: boolean;
  setAreaDialogOpen: (open: boolean) => void;
  openAreaSelector: (options?: {
    onClosed?: (() => void) | undefined;
    /** Se llama cuando la persona confirma un área (zona, mapa o GPS), no al descartar. */
    onApplied?: (() => void) | undefined;
  }) => void;
  notifyAreaApplied: () => void;
  restoreAreaDialogFocus: () => void;
  requestGpsLocation: (radiusOverride?: number) => void;
  selectZone: (zoneSlug: string, radiusMeters?: number) => void;
  selectMapArea: (location: MerchantLocation, radiusMeters: number) => void;
  setRadiusMeters: (radiusMeters: number) => void;
  clearArea: () => void;
};

export type UserLocationProviderProps = {
  children: ReactNode;
  /** Estado de sesión opcional (permite limpiar la zona al salir o cambiar de cuenta). */
  sessionStatus?: SessionStatus | undefined;
  /** Id de la cuenta autenticada (solo en memoria, para detectar cambio de usuario). */
  sessionUserId?: string | undefined;
};

const UserLocationContext = createContext<SharedUserLocationValue | null>(null);

/**
 * Comparte la zona aproximada del cliente (GPS, zona de Corrientes o área en el mapa)
 * exclusivamente en memoria de React (RNF-09): nunca escribe en URL, storage ni cookies.
 * Limpia ubicación y selección al cerrar sesión, expirar el token o cambiar de cuenta.
 */
export function UserLocationProvider({
  children,
  sessionStatus,
  sessionUserId,
}: UserLocationProviderProps) {
  const optionalSession = useOptionalSession();
  const effectiveStatus = sessionStatus ?? optionalSession?.status;
  const gps = useUserLocation();

  const [manualSelection, setManualSelection] = useState<ManualAreaSelection | null>(null);
  const [customRadiusMeters, setCustomRadiusMeters] = useState<number | null>(null);
  const [awaitingGps, setAwaitingGps] = useState<{ radius: number | null } | null>(null);
  const [areaDialogOpen, setAreaDialogOpen] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const onDialogClosedRef = useRef<(() => void) | undefined>(undefined);
  const onAreaAppliedRef = useRef<(() => void) | undefined>(undefined);

  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [sessionTracker, setSessionTracker] = useState<{
    hadAuthenticated: boolean;
    ownerUserId: string | undefined;
  }>({
    hadAuthenticated: effectiveStatus === 'authenticated',
    ownerUserId: effectiveStatus !== 'visitor' ? sessionUserId : undefined,
  });

  const {
    state: gpsState,
    requestLocation: gpsRequestLocation,
    clearLocation: gpsClearLocation,
  } = gps;

  // Limpia cualquier zona o GPS retenido al cerrar sesión, expirar o cambiar de cuenta (RNF-09),
  // siguiendo el mismo patrón de sincronización en render que `AssistantProvider`.
  const switchedAccount =
    sessionTracker.ownerUserId !== undefined &&
    sessionUserId !== undefined &&
    sessionTracker.ownerUserId !== sessionUserId;
  const signedOut = sessionTracker.hadAuthenticated && effectiveStatus === 'visitor';

  if (switchedAccount || signedOut) {
    setSessionTracker({
      hadAuthenticated: effectiveStatus === 'authenticated',
      ownerUserId: signedOut ? undefined : sessionUserId,
    });
    setManualSelection(null);
    setCustomRadiusMeters(null);
    setAwaitingGps(null);
    setAreaDialogOpen(false);
    setSessionEpoch((epoch) => epoch + 1);
  } else {
    const nextHadAuth = sessionTracker.hadAuthenticated || effectiveStatus === 'authenticated';
    const nextOwner =
      sessionTracker.ownerUserId === undefined &&
      sessionUserId !== undefined &&
      effectiveStatus !== 'visitor'
        ? sessionUserId
        : sessionTracker.ownerUserId;
    if (
      nextHadAuth !== sessionTracker.hadAuthenticated ||
      nextOwner !== sessionTracker.ownerUserId
    ) {
      setSessionTracker({ hadAuthenticated: nextHadAuth, ownerUserId: nextOwner });
    }
  }

  // Al cambiar de cuenta o cerrar sesión limpiamos también el estado interno del GPS.
  const prevEpochRef = useRef(sessionEpoch);
  useEffect(() => {
    if (prevEpochRef.current === sessionEpoch) return;
    prevEpochRef.current = sessionEpoch;
    returnFocusRef.current = null;
    onDialogClosedRef.current = undefined;
    onAreaAppliedRef.current = undefined;
    gpsClearLocation();
  }, [sessionEpoch, gpsClearLocation]);

  // Al pedir GPS teniendo una zona manual activa, la conservamos hasta recibir una posición válida.
  if (awaitingGps !== null) {
    if (gpsState.status === 'ready') {
      setAwaitingGps(null);
      setManualSelection(null);
      setCustomRadiusMeters(awaitingGps.radius);
    } else if (
      gpsState.status === 'error' ||
      gpsState.status === 'denied' ||
      gpsState.status === 'unsupported'
    ) {
      setAwaitingGps(null);
    }
  }

  const requestGpsLocation = useCallback(
    (radiusOverride?: number) => {
      setAwaitingGps({ radius: radiusOverride ?? null });
      gpsRequestLocation();
    },
    [gpsRequestLocation],
  );

  const selectZone = useCallback(
    (zoneSlug: string, radiusMeters: number = DEFAULT_MANUAL_AREA_RADIUS_METERS) => {
      const zone = findCorrientesZone(zoneSlug);
      if (!zone) return;
      setAwaitingGps(null);
      // Limpia siempre coordenadas o errores GPS previos en memoria (RNF-09).
      gpsClearLocation();
      setManualSelection({
        location: roundLocationTo100m(zone.center),
        source: 'zone',
        zoneSlug: zone.slug,
      });
      setCustomRadiusMeters(radiusMeters);
    },
    [gpsClearLocation],
  );

  const selectMapArea = useCallback(
    (location: MerchantLocation, radiusMeters: number) => {
      setAwaitingGps(null);
      // Limpia siempre coordenadas o errores GPS previos en memoria (RNF-09).
      gpsClearLocation();
      setManualSelection({
        location: roundLocationTo100m(location),
        source: 'map',
      });
      setCustomRadiusMeters(radiusMeters);
    },
    [gpsClearLocation],
  );

  const setRadiusMeters = useCallback((radiusMeters: number) => {
    setCustomRadiusMeters(radiusMeters);
  }, []);

  const openAreaSelector = useCallback<SharedUserLocationValue['openAreaSelector']>((options) => {
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    onDialogClosedRef.current = options?.onClosed;
    onAreaAppliedRef.current = options?.onApplied;
    setAreaDialogOpen(true);
  }, []);

  const notifyAreaApplied = useCallback(() => {
    const onApplied = onAreaAppliedRef.current;
    onAreaAppliedRef.current = undefined;
    onApplied?.();
  }, []);

  const restoreAreaDialogFocus = useCallback(() => {
    const onClosed = onDialogClosedRef.current;
    onDialogClosedRef.current = undefined;
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (onClosed) {
      onClosed();
      return;
    }
    if (target?.isConnected) target.focus();
  }, []);

  const clearArea = useCallback(() => {
    setAwaitingGps(null);
    setManualSelection(null);
    setCustomRadiusMeters(null);
    gpsClearLocation();
  }, [gpsClearLocation]);

  const activeLocation: MerchantLocation | null = manualSelection
    ? manualSelection.location
    : gpsState.status === 'ready'
      ? gpsState.location
      : null;

  const source: AreaSelectionSource = manualSelection
    ? manualSelection.source
    : gpsState.status === 'ready'
      ? 'gps'
      : 'none';

  const radiusMeters =
    customRadiusMeters ??
    (manualSelection ? DEFAULT_MANUAL_AREA_RADIUS_METERS : NEARBY_DEFAULT_RADIUS_METERS);

  const areaSummary = useMemo(
    () =>
      describeApproximateArea({
        location: activeLocation,
        radiusMeters,
        source,
        zoneSlug: manualSelection?.zoneSlug,
      }),
    [activeLocation, manualSelection?.zoneSlug, radiusMeters, source],
  );

  const value = useMemo<SharedUserLocationValue>(
    () => ({
      gps,
      manualSelection,
      activeLocation,
      source,
      radiusMeters,
      areaSummary,
      areaDialogOpen,
      setAreaDialogOpen,
      openAreaSelector,
      restoreAreaDialogFocus,
      notifyAreaApplied,
      requestGpsLocation,
      selectZone,
      selectMapArea,
      setRadiusMeters,
      clearArea,
    }),
    [
      gps,
      manualSelection,
      activeLocation,
      source,
      radiusMeters,
      areaSummary,
      areaDialogOpen,
      setAreaDialogOpen,
      openAreaSelector,
      restoreAreaDialogFocus,
      notifyAreaApplied,
      requestGpsLocation,
      selectZone,
      selectMapArea,
      setRadiusMeters,
      clearArea,
    ],
  );

  return <UserLocationContext.Provider value={value}>{children}</UserLocationContext.Provider>;
}

/**
 * Envuelve en `UserLocationProvider` solo si todavía no existe uno arriba: evita errores y hooks
 * condicionales cuando `TopNav` o `MerchantsDirectory` se renderizan aislados en tests.
 */
export function EnsureUserLocationProvider({ children }: { children: ReactNode }) {
  const existing = useContext(UserLocationContext);
  if (existing) return <>{children}</>;
  return <UserLocationProvider>{children}</UserLocationProvider>;
}

export function useSharedUserLocation(): SharedUserLocationValue {
  const context = useContext(UserLocationContext);
  if (!context) {
    throw new Error('useSharedUserLocation debe usarse dentro de UserLocationProvider.');
  }
  return context;
}
