'use client';

import type { MerchantLocation } from '@cartio/shared';
import { LocateFixed } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import type { MerchantFilters } from '@/lib/merchants/filters';
import { isViewportTooWide, parseMapCenter, type MapViewport } from '@/lib/merchants/map';
import { useMerchantMap } from '@/lib/merchants/use-merchant-map';
import { cn } from '@/lib/utils';

import type { RecenterTarget } from './merchant-map-canvas';
import { MerchantMapCard } from './merchant-map-card';
import { MerchantMapSkeleton } from './merchant-map-skeleton';

const MerchantMapCanvas = dynamic(
  () => import('./merchant-map-canvas').then((mod) => mod.MerchantMapCanvas),
  { ssr: false, loading: () => <MerchantMapSkeleton /> },
);

export type MerchantMapProps = {
  filters: MerchantFilters;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  userLocation: MerchantLocation | null;
  radiusMeters?: number | undefined;
  canLocate: boolean;
  isLocating: boolean;
  onRequestCenterOnUser: () => void;
  selectedMerchantId: string | null;
  onSelectMerchant: (merchantId: string | null) => void;
  className?: string | undefined;
};

/** Vista de mapa interactivo de comercios (`09c-mapa-mobile` y columna derecha de `09-descubrir-desktop`). */
export function MerchantMap({
  filters,
  hasActiveFilters,
  onClearFilters,
  userLocation,
  radiusMeters,
  canLocate,
  isLocating,
  onRequestCenterOnUser,
  selectedMerchantId,
  onSelectMerchant,
  className,
}: MerchantMapProps) {
  // Centro por defecto del mapa (`NEXT_PUBLIC_MAP_CENTER`): se lee una sola vez.
  const defaultCenter = useMemo(() => parseMapCenter(process.env.NEXT_PUBLIC_MAP_CENTER), []);
  const [initialCenter] = useState<MerchantLocation>(() => userLocation ?? defaultCenter);
  const [viewport, setViewport] = useState<MapViewport | null>(null);
  const [recenterTarget, setRecenterTarget] = useState<RecenterTarget | null>(null);
  const recenterSeqRef = useRef(0);
  const lastUserLocationRef = useRef<MerchantLocation | null>(userLocation);

  const mapQuery = useMerchantMap(filters, viewport);
  const tooWide = viewport !== null && isViewportTooWide(viewport);
  const pins = useMemo(() => mapQuery.data?.items ?? [], [mapQuery.data]);
  const selectedPin = useMemo(
    () => (selectedMerchantId ? (pins.find((pin) => pin.id === selectedMerchantId) ?? null) : null),
    [pins, selectedMerchantId],
  );

  const triggerRecenter = useCallback((location: MerchantLocation) => {
    recenterSeqRef.current += 1;
    setRecenterTarget({ location, seq: recenterSeqRef.current });
  }, []);

  // Cuando llega la ubicación (desde "Cerca tuyo" o desde el botón del mapa), el mapa se centra solo.
  useEffect(() => {
    const previous = lastUserLocationRef.current;
    lastUserLocationRef.current = userLocation;
    if (!userLocation) return;
    if (
      previous &&
      previous.latitude === userLocation.latitude &&
      previous.longitude === userLocation.longitude
    ) {
      return;
    }
    triggerRecenter(userLocation);
  }, [userLocation, triggerRecenter]);

  const handleCenterClick = () => {
    if (userLocation) {
      triggerRecenter(userLocation);
      return;
    }
    onRequestCenterOnUser();
  };

  return (
    <section
      aria-label="Mapa de comercios"
      aria-busy={mapQuery.isFetching ? true : undefined}
      className={cn(
        'relative isolate h-[calc(100dvh-15rem)] min-h-96 w-full overflow-hidden rounded-md border-2 border-ink bg-sunken',
        className,
      )}
    >
      <MerchantMapCanvas
        initialCenter={initialCenter}
        pins={pins}
        selectedMerchantId={selectedMerchantId}
        userLocation={userLocation}
        radiusMeters={radiusMeters}
        recenterTarget={recenterTarget}
        onViewportChange={setViewport}
        onSelectPin={(merchantId) => onSelectMerchant(merchantId)}
        onMapBackgroundClick={() => onSelectMerchant(null)}
      />

      {canLocate && (
        <div className="absolute top-3 right-3 z-10">
          <Button
            type="button"
            variant="secondary"
            loading={isLocating}
            onClick={handleCenterClick}
            aria-label="Centrar en mi ubicación"
            className="min-h-11 min-w-11 px-2.5 lg:px-3"
          >
            <LocateFixed aria-hidden="true" />
            <span className="hidden lg:inline">Centrar en mi ubicación</span>
          </Button>
        </div>
      )}

      {tooWide && (
        <div
          role="status"
          className="absolute top-3 right-16 left-14 z-10 max-w-64 rounded-md border-2 border-ink bg-paper px-3 py-2 text-xs font-medium text-ink shadow-sm"
        >
          Acercá el mapa para ver comercios en esta zona.
        </div>
      )}

      {!tooWide && mapQuery.isError && (
        <Card
          role="alert"
          className="absolute top-3 right-16 left-14 z-10 max-w-72 items-start gap-2 p-3 shadow-md"
        >
          <p className="font-display text-sm font-bold">No pudimos cargar el mapa</p>
          <p className="text-xs text-ink-muted">
            {mapQuery.error instanceof ApiError
              ? mapQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" className="min-h-11" onClick={() => void mapQuery.refetch()}>
            Reintentar
          </Button>
        </Card>
      )}

      {!tooWide &&
        !mapQuery.isPending &&
        !mapQuery.isError &&
        viewport !== null &&
        pins.length === 0 && (
          <div
            role="status"
            className="absolute top-3 right-16 left-14 z-10 flex max-w-72 flex-col items-start gap-2 rounded-md border-2 border-ink bg-paper p-3 text-xs text-ink shadow-sm"
          >
            <p className="font-semibold">No encontramos comercios en esta zona.</p>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                className="min-h-11"
                onClick={() => triggerRecenter(defaultCenter)}
              >
                Ver la zona con comercios
              </Button>
              {hasActiveFilters && (
                <Button variant="secondary" className="min-h-11" onClick={onClearFilters}>
                  Limpiar filtros
                </Button>
              )}
            </div>
          </div>
        )}

      {!tooWide && !mapQuery.isError && mapQuery.data?.truncated && !selectedPin && (
        <div
          role="status"
          className="absolute bottom-7 left-3 z-10 max-w-72 rounded-md border-2 border-ink bg-paper px-3 py-1.5 text-xs text-ink shadow-sm"
        >
          Mostrando los primeros comercios de esta zona. Acercá el mapa para ver más.
        </div>
      )}

      {!tooWide && selectedPin && (
        <div className="absolute inset-x-3 bottom-7 z-10">
          <MerchantMapCard
            pin={selectedPin}
            userLocation={userLocation}
            onClose={() => onSelectMerchant(null)}
          />
        </div>
      )}
    </section>
  );
}
