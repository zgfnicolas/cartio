'use client';

import { roundLocationTo100m, type MerchantLocation } from '@cartio/shared';
import { LocateFixed, MapPin } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AREA_RADIUS_OPTIONS_METERS,
  CORRIENTES_ZONES,
  DEFAULT_MANUAL_AREA_RADIUS_METERS,
  describeApproximateArea,
  formatRadiusKm,
  type AreaSelectionSource,
  type CorrientesZone,
} from '@/lib/merchants/corrientes-zones';
import { parseMapCenter } from '@/lib/merchants/map';
import { useSharedUserLocation } from '@/lib/merchants/user-location-context';

function AreaMapSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex h-full min-h-56 w-full flex-col justify-end bg-sunken p-3"
    >
      <span className="sr-only">Cargando mapa de zonas…</span>
      <Skeleton className="h-8 w-44 rounded-md bg-paper" />
    </div>
  );
}

const AreaPickerCanvas = dynamic(
  () => import('./area-picker-canvas').then((mod) => mod.AreaPickerCanvas),
  { ssr: false, loading: () => <AreaMapSkeleton /> },
);

export type AreaSelectorDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * Modal para elegir una zona aproximada sin exponer ni persistir la dirección exacta (RNF-09).
 * Ofrece las 12 zonas de Corrientes, selector de radio, mapa interactivo con círculo y GPS aproximado.
 */
export function AreaSelectorDialog({ open, onOpenChange }: AreaSelectorDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <AreaSelectorDialogBody onClose={() => onOpenChange(false)} />}
    </Dialog>
  );
}

/**
 * Se monta únicamente mientras `open === true`: así cada apertura (programática o por clic) parte
 * siempre del estado vigente en memoria y nunca pide teselas para un borrador descartado (RNF-09).
 */
function AreaSelectorDialogBody({ onClose }: { onClose: () => void }) {
  const {
    gps,
    manualSelection,
    activeLocation,
    radiusMeters,
    selectZone,
    selectMapArea,
    setRadiusMeters,
    requestGpsLocation,
    clearArea,
    restoreAreaDialogFocus,
    notifyAreaApplied,
  } = useSharedUserLocation();

  const defaultCenter = useMemo(
    () => roundLocationTo100m(parseMapCenter(process.env.NEXT_PUBLIC_MAP_CENTER)),
    [],
  );

  const [draftCenter, setDraftCenter] = useState<MerchantLocation>(
    () => activeLocation ?? defaultCenter,
  );
  const [draftRadius, setDraftRadius] = useState<number>(() =>
    activeLocation ? radiusMeters : DEFAULT_MANUAL_AREA_RADIUS_METERS,
  );
  const [draftZoneSlug, setDraftZoneSlug] = useState<string | undefined>(
    () => manualSelection?.zoneSlug,
  );
  const [draftSource, setDraftSource] = useState<AreaSelectionSource>(() =>
    activeLocation ? (manualSelection ? manualSelection.source : 'gps') : 'map',
  );
  const [recenterSeq, setRecenterSeq] = useState(0);
  const [awaitingGps, setAwaitingGps] = useState(false);

  // Cerrar el modal recién cuando el GPS confirma una posición válida; en error queda abierto
  // mostrando el aviso sin perder la zona manual previa.
  useEffect(() => {
    if (!awaitingGps) return;
    if (gps.state.status === 'ready') {
      notifyAreaApplied();
      onClose();
    }
  }, [awaitingGps, gps.state.status, notifyAreaApplied, onClose]);

  const previewSummary = useMemo(
    () =>
      describeApproximateArea({
        location: draftCenter,
        radiusMeters: draftRadius,
        source: draftSource,
        zoneSlug: draftZoneSlug,
      }),
    [draftCenter, draftRadius, draftSource, draftZoneSlug],
  );

  const handleSelectZoneChip = (zone: CorrientesZone) => {
    setAwaitingGps(false);
    setDraftCenter(zone.center);
    setDraftZoneSlug(zone.slug);
    setDraftSource('zone');
    setRecenterSeq((seq) => seq + 1);
  };

  const handleSelectRadius = (nextRadius: number) => {
    setDraftRadius(nextRadius);
    setRecenterSeq((seq) => seq + 1);
  };

  const handleMapPick = (location: MerchantLocation) => {
    setAwaitingGps(false);
    setDraftCenter(roundLocationTo100m(location));
    setDraftZoneSlug(undefined);
    setDraftSource('map');
  };

  const handleUseGps = () => {
    setAwaitingGps(true);
    requestGpsLocation(draftRadius);
  };

  const handleClear = () => {
    setAwaitingGps(false);
    clearArea();
    onClose();
  };

  const handleApply = () => {
    if (draftSource === 'zone' && draftZoneSlug) {
      selectZone(draftZoneSlug, draftRadius);
    } else if (draftSource === 'gps' && manualSelection === null) {
      setRadiusMeters(draftRadius);
    } else {
      selectMapArea(draftCenter, draftRadius);
    }
    notifyAreaApplied();
    onClose();
  };

  const canUseGps = gps.state.status !== 'denied' && gps.state.status !== 'unsupported';
  const gpsFailed = awaitingGps && gps.state.status === 'error';
  const gpsLocating = awaitingGps && gps.state.status === 'locating';

  return (
    <DialogContent
      overlayClassName="z-60"
      className="z-60 max-h-[calc(100dvh-2rem)] max-w-2xl overflow-y-auto bg-paper"
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreAreaDialogFocus();
      }}
    >
      <DialogHeader>
        <DialogTitle className="font-display text-2xl font-extrabold text-ink">
          ¿Por qué zona querés explorar?
        </DialogTitle>
        <DialogDescription>
          Elegí una zona de Corrientes o marcá un área aproximada en el mapa (teselas de
          OpenStreetMap). También la usa el asistente de IA para buscar cerca tuyo; se redondea a
          unos 100 metros, queda solo en memoria y nunca viaja en la URL ni se guarda ni se envía al
          modelo.
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="font-sans text-sm font-semibold text-ink">
            Zonas y puntos de referencia
          </legend>
          <div className="flex flex-wrap gap-2">
            {CORRIENTES_ZONES.map((zone) => {
              const selected = draftZoneSlug === zone.slug;
              return (
                <Chip
                  key={zone.slug}
                  selected={selected}
                  onClick={() => handleSelectZoneChip(zone)}
                >
                  {zone.name}
                </Chip>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="font-sans text-sm font-semibold text-ink">Radio del área</legend>
          <div className="flex flex-wrap gap-2">
            {AREA_RADIUS_OPTIONS_METERS.map((option) => (
              <Chip
                key={option}
                selected={draftRadius === option}
                onClick={() => handleSelectRadius(option)}
              >
                {formatRadiusKm(option)}
              </Chip>
            ))}
          </div>
        </fieldset>

        <div className="flex flex-col gap-2">
          <div className="relative isolate h-56 w-full overflow-hidden rounded-md border-2 border-ink bg-sunken sm:h-64">
            <AreaPickerCanvas
              center={draftCenter}
              radiusMeters={draftRadius}
              recenterSeq={recenterSeq}
              onSelectLocation={handleMapPick}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border-2 border-ink bg-cream px-3 py-2 text-sm text-ink">
            <span className="inline-flex min-w-0 items-center gap-2 font-semibold">
              <MapPin aria-hidden="true" className="size-4 shrink-0 text-orange" />
              <span className="truncate">Vista previa: {previewSummary.fullLabel}</span>
            </span>
            <span className="text-xs text-ink-muted">
              Tocá el mapa o arrastrá el círculo aproximado
            </span>
          </div>
        </div>

        <div className="flex flex-col items-start gap-2">
          {canUseGps ? (
            <>
              <Button
                type="button"
                variant="secondary"
                loading={gpsLocating}
                onClick={handleUseGps}
              >
                <LocateFixed aria-hidden="true" />
                {gpsLocating ? 'Ubicando…' : 'Usar mi ubicación aproximada'}
              </Button>
              {gpsFailed && (
                <p role="alert" className="text-sm font-medium text-error">
                  No pudimos obtener tu ubicación aproximada. Podés reintentar o elegir una zona en
                  el mapa.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-ink-muted">
              El permiso de ubicación está desactivado en tu navegador. Podés elegir igual cualquier
              zona o marcar un área en el mapa.
            </p>
          )}
        </div>
      </div>

      <DialogFooter className="flex-wrap gap-2 sm:justify-between">
        <div>
          {activeLocation !== null && (
            <Button type="button" variant="secondary" onClick={handleClear}>
              Ver toda la ciudad
            </Button>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="default" onClick={handleApply}>
            Aplicar zona
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  );
}
