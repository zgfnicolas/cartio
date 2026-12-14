'use client';

import type { MerchantLocation } from '@cartio/shared';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  formatCoordinateInput,
  parseLocationInputs,
  roundLocationPin,
} from '@/lib/merchants/location-picker';
import { parseMapCenter } from '@/lib/merchants/map';
import { cn } from '@/lib/utils';

import type { PickerRecenterTarget } from './location-picker-canvas';

function LocationPickerSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="flex h-full min-h-64 w-full flex-col justify-end bg-sunken p-3"
    >
      <span className="sr-only">Cargando mapa…</span>
      <Skeleton className="h-8 w-48 rounded-md bg-paper" />
    </div>
  );
}

const LocationPickerCanvas = dynamic(
  () => import('./location-picker-canvas').then((mod) => mod.LocationPickerCanvas),
  { ssr: false, loading: () => <LocationPickerSkeleton /> },
);

export type LocationPickerProps = {
  value: MerchantLocation | null;
  onChange: (location: MerchantLocation | null) => void;
  label?: string | undefined;
  description?: string | undefined;
  required?: boolean | undefined;
  error?: string | undefined;
  disabled?: boolean | undefined;
  className?: string | undefined;
};

type CoordinateDraft = {
  baseValue: MerchantLocation | null;
  lat: string;
  lng: string;
  latTouched: boolean;
  lngTouched: boolean;
  latitudeError?: string | undefined;
  longitudeError?: string | undefined;
  formError?: string | undefined;
};

function sameLocation(a: MerchantLocation | null, b: MerchantLocation | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return a.latitude === b.latitude && a.longitude === b.longitude;
}

/**
 * Selector de ubicación en el mapa para alta del administrador (#92) y perfil del dueño (#88).
 * Combina mapa interactivo (`ssr: false`) con campos numéricos sincronizados para teclado (RNF-05)
 * y redondeo a 6 decimales compatible con la geocerca de RN-04.
 */
export function LocationPicker({
  value,
  onChange,
  label = 'Ubicación en el mapa',
  description = 'Tocá el mapa o arrastrá el marcador hasta la puerta del comercio.',
  required = false,
  error,
  disabled = false,
  className,
}: LocationPickerProps) {
  const descriptionId = useId();
  const errorId = useId();
  const [initialCenter] = useState<MerchantLocation>(
    () => value ?? parseMapCenter(process.env.NEXT_PUBLIC_MAP_CENTER),
  );
  const [draft, setDraft] = useState<CoordinateDraft | null>(null);
  const [recenterTarget, setRecenterTarget] = useState<PickerRecenterTarget | null>(null);
  const recenterSeqRef = useRef(0);
  const lastInternalValueRef = useRef<MerchantLocation | null>(value);

  const triggerRecenter = useCallback((location: MerchantLocation) => {
    recenterSeqRef.current += 1;
    setRecenterTarget({ location, seq: recenterSeqRef.current });
  }, []);

  // Si el formulario padre carga `value` de forma asíncrona (ej. `reset()` en #88), centramos el mapa.
  useEffect(() => {
    if (value && !sameLocation(value, lastInternalValueRef.current)) {
      lastInternalValueRef.current = value;
      triggerRecenter(value);
    } else if (!value) {
      lastInternalValueRef.current = null;
    }
  }, [value, triggerRecenter]);

  const applyLocationFromMap = useCallback(
    (next: MerchantLocation) => {
      const rounded = roundLocationPin(next);
      lastInternalValueRef.current = rounded;
      setDraft(null);
      onChange(rounded);
    },
    [onChange],
  );

  const activeDraft = draft && sameLocation(draft.baseValue, value) ? draft : null;
  const latText = activeDraft
    ? activeDraft.lat
    : value
      ? formatCoordinateInput(value.latitude)
      : '';
  const lngText = activeDraft
    ? activeDraft.lng
    : value
      ? formatCoordinateInput(value.longitude)
      : '';

  const handleCoordinateInput = (nextLat: string, nextLng: string, editedField: 'lat' | 'lng') => {
    const latTouched = activeDraft?.latTouched ?? editedField === 'lat';
    const lngTouched = activeDraft?.lngTouched ?? editedField === 'lng';
    const result = parseLocationInputs(nextLat, nextLng, { required });

    if (result.ok) {
      lastInternalValueRef.current = result.location;
      setDraft({
        baseValue: result.location,
        lat: nextLat,
        lng: nextLng,
        latTouched,
        lngTouched,
      });
      triggerRecenter(result.location);
      onChange(result.location);
      return;
    }

    // Si había una ubicación previa válida y la edición la invalidó, avisamos `null` al formulario
    // padre para evitar que envíe silenciosamente coordenadas viejas (RN-04, RN-20).
    if (value !== null) {
      lastInternalValueRef.current = null;
      onChange(null);
    }

    setDraft({
      baseValue: null,
      lat: nextLat,
      lng: nextLng,
      latTouched,
      lngTouched,
      latitudeError: latTouched ? result.latitudeError : undefined,
      longitudeError: lngTouched ? result.longitudeError : undefined,
      formError: latTouched && lngTouched ? result.formError : undefined,
    });
  };

  const handleCoordinateBlur = (field: 'lat' | 'lng') => {
    const latTouched = (activeDraft?.latTouched ?? false) || field === 'lat';
    const lngTouched = (activeDraft?.lngTouched ?? false) || field === 'lng';
    const result = parseLocationInputs(latText, lngText, { required });
    if (result.ok) return;

    setDraft({
      baseValue: value,
      lat: latText,
      lng: lngText,
      latTouched,
      lngTouched,
      latitudeError: latTouched ? result.latitudeError : undefined,
      longitudeError: lngTouched ? result.longitudeError : undefined,
      formError: result.formError,
    });
  };

  const combinedFormError = error ?? activeDraft?.formError;
  const fieldsetDescribedBy =
    [description ? descriptionId : undefined, combinedFormError ? errorId : undefined]
      .filter(Boolean)
      .join(' ') || undefined;
  const groupInvalid =
    Boolean(combinedFormError) && !activeDraft?.latitudeError && !activeDraft?.longitudeError;

  return (
    <fieldset
      disabled={disabled}
      aria-describedby={fieldsetDescribedBy}
      className={cn('@container flex min-w-0 flex-col gap-3', className)}
    >
      <legend className="font-sans text-sm font-semibold text-ink">
        {label}
        {required && (
          <span aria-hidden="true" className="ml-0.5 text-error">
            *
          </span>
        )}
      </legend>

      {description && (
        <p id={descriptionId} className="font-sans text-sm text-ink-muted">
          {description}
        </p>
      )}

      <div className="relative isolate h-64 w-full overflow-hidden rounded-md border-2 border-ink bg-sunken">
        <LocationPickerCanvas
          initialCenter={initialCenter}
          value={value}
          disabled={disabled}
          recenterTarget={recenterTarget}
          onChange={applyLocationFromMap}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 @sm:grid-cols-2">
        <Field error={activeDraft?.latitudeError}>
          <FieldLabel>Latitud</FieldLabel>
          <Input
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={latText}
            placeholder="-27.4692"
            aria-invalid={groupInvalid || undefined}
            aria-describedby={groupInvalid ? errorId : undefined}
            onChange={(event) => handleCoordinateInput(event.target.value, lngText, 'lat')}
            onBlur={() => handleCoordinateBlur('lat')}
          />
          <FieldError />
        </Field>

        <Field error={activeDraft?.longitudeError}>
          <FieldLabel>Longitud</FieldLabel>
          <Input
            type="text"
            inputMode="decimal"
            disabled={disabled}
            value={lngText}
            placeholder="-58.8306"
            aria-invalid={groupInvalid || undefined}
            aria-describedby={groupInvalid ? errorId : undefined}
            onChange={(event) => handleCoordinateInput(latText, event.target.value, 'lng')}
            onBlur={() => handleCoordinateBlur('lng')}
          />
          <FieldError />
        </Field>
      </div>

      {combinedFormError && (
        <p id={errorId} role="alert" className="font-sans text-sm font-medium text-error">
          {combinedFormError}
        </p>
      )}
    </fieldset>
  );
}
