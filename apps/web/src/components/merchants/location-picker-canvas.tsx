'use client';

import { merchantLocationSchema, type MerchantLocation } from '@cartio/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

import { roundLocationPin } from '@/lib/merchants/location-picker';
import { DEFAULT_MAP_ZOOM, getMapTilesUrl, toLeafletLatLng } from '@/lib/merchants/map';

export type PickerRecenterTarget = {
  location: MerchantLocation;
  seq: number;
};

export type LocationPickerCanvasProps = {
  initialCenter: MerchantLocation;
  value: MerchantLocation | null;
  disabled: boolean;
  recenterTarget: PickerRecenterTarget | null;
  onChange: (location: MerchantLocation) => void;
};

/** Marcador naranja de `docs/screens.md` (`14a` y `15b`) sin `style` inline. */
export function buildPickerPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'cartio-map-pin',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: '<span class="flex size-11 items-center justify-center rounded-full border-[3px] border-ink bg-orange shadow-md"><span aria-hidden="true" class="size-3 rounded-full border-2 border-ink bg-paper"></span><span class="sr-only">Ubicación del comercio</span></span>',
  });
}

type PickerMapControllerProps = {
  disabled: boolean;
  recenterTarget: PickerRecenterTarget | null;
  onChange: (location: MerchantLocation) => void;
};

function normalizeAndValidateLatLng(latitude: number, longitude: number): MerchantLocation | null {
  const clampedLat = Math.min(90, Math.max(-90, latitude));
  const wrappedLng = ((((longitude + 180) % 360) + 360) % 360) - 180;
  const parsed = merchantLocationSchema.safeParse({
    latitude: clampedLat,
    longitude: wrappedLng,
  });
  return parsed.success ? roundLocationPin(parsed.data) : null;
}

function PickerMapController({ disabled, recenterTarget, onChange }: PickerMapControllerProps) {
  const map = useMap();
  const lastRecenterSeqRef = useRef<number | null>(null);

  useEffect(() => {
    if (!recenterTarget || recenterTarget.seq === lastRecenterSeqRef.current) return;
    lastRecenterSeqRef.current = recenterTarget.seq;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    map.setView(
      toLeafletLatLng(recenterTarget.location),
      Math.max(map.getZoom(), DEFAULT_MAP_ZOOM),
      { animate: !prefersReducedMotion },
    );
  }, [map, recenterTarget]);

  useMapEvents({
    click: (event) => {
      if (disabled) return;
      const wrapped =
        typeof map.wrapLatLng === 'function' ? map.wrapLatLng(event.latlng) : event.latlng;
      const normalized = normalizeAndValidateLatLng(wrapped.lat, wrapped.lng);
      if (normalized) onChange(normalized);
    },
  });

  return null;
}

/** Lienzo Leaflet para marcar o arrastrar la ubicación del comercio (`ssr: false`). */
export function LocationPickerCanvas({
  initialCenter,
  value,
  disabled,
  recenterTarget,
  onChange,
}: LocationPickerCanvasProps) {
  const tilesUrl = useMemo(
    () =>
      getMapTilesUrl(process.env.NEXT_PUBLIC_MAP_TILES_URL, process.env.NODE_ENV === 'development'),
    [],
  );
  const pinIcon = useMemo(() => buildPickerPinIcon(), []);

  return (
    <MapContainer
      center={toLeafletLatLng(initialCenter)}
      zoom={DEFAULT_MAP_ZOOM}
      scrollWheelZoom={!disabled}
      className="size-full"
    >
      <TileLayer
        url={tilesUrl}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />

      <PickerMapController
        disabled={disabled}
        recenterTarget={recenterTarget}
        onChange={onChange}
      />

      {value && (
        <Marker
          position={toLeafletLatLng(value)}
          icon={pinIcon}
          draggable={!disabled}
          keyboard={!disabled}
          alt="Ubicación del comercio"
          title="Ubicación del comercio"
          eventHandlers={{
            dragend: (event) => {
              if (disabled) return;
              const marker = event.target as L.Marker;
              const latlng = marker.getLatLng();
              const normalized = normalizeAndValidateLatLng(latlng.lat, latlng.lng);
              if (normalized) onChange(normalized);
            },
          }}
        />
      )}
    </MapContainer>
  );
}
