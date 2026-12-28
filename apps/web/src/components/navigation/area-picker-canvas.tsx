'use client';

import { merchantLocationSchema, roundLocationTo100m, type MerchantLocation } from '@cartio/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';

import { DEFAULT_MAP_ZOOM, getMapTilesUrl, toLeafletLatLng } from '@/lib/merchants/map';

export type AreaPickerCanvasProps = {
  center: MerchantLocation;
  radiusMeters: number;
  recenterSeq: number;
  onSelectLocation: (location: MerchantLocation) => void;
};

/** Marcador naranja del centro aproximado de la zona sin `style` inline (CSP #185). */
function buildAreaCenterIcon(): L.DivIcon {
  return L.divIcon({
    className: 'cartio-map-pin',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: '<span class="flex size-11 items-center justify-center rounded-full border-[3px] border-ink bg-orange shadow-md"><span aria-hidden="true" class="size-3 rounded-full border-2 border-ink bg-paper"></span><span class="sr-only">Centro aproximado de la zona</span></span>',
  });
}

function normalizeAndRound(latitude: number, longitude: number): MerchantLocation | null {
  const clampedLat = Math.min(90, Math.max(-90, latitude));
  const wrappedLng = ((((longitude + 180) % 360) + 360) % 360) - 180;
  const parsed = merchantLocationSchema.safeParse({
    latitude: clampedLat,
    longitude: wrappedLng,
  });
  return parsed.success ? roundLocationTo100m(parsed.data) : null;
}

function zoomForRadius(radiusMeters: number): number {
  if (radiusMeters <= 1000) return 14;
  if (radiusMeters <= 2000) return 13;
  if (radiusMeters <= 5000) return 12;
  return 11;
}

function AreaMapController({
  center,
  radiusMeters,
  recenterSeq,
  onSelectLocation,
}: {
  center: MerchantLocation;
  radiusMeters: number;
  recenterSeq: number;
  onSelectLocation: (location: MerchantLocation) => void;
}) {
  const map = useMap();
  const lastRecenterSeqRef = useRef<number | null>(null);

  // Dentro de un Dialog animado, Leaflet necesita recalcular el tamaño del contenedor (#239).
  useEffect(() => {
    const container = map.getContainer();
    const invalidate = () => map.invalidateSize();
    const frame = requestAnimationFrame(invalidate);

    if (typeof ResizeObserver === 'undefined') {
      return () => cancelAnimationFrame(frame);
    }

    const observer = new ResizeObserver(invalidate);
    observer.observe(container);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [map]);

  useEffect(() => {
    if (lastRecenterSeqRef.current === recenterSeq) return;
    lastRecenterSeqRef.current = recenterSeq;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    map.setView(toLeafletLatLng(center), zoomForRadius(radiusMeters), {
      animate: !prefersReducedMotion,
    });
  }, [center, map, radiusMeters, recenterSeq]);

  useMapEvents({
    click: (event) => {
      const wrapped =
        typeof map.wrapLatLng === 'function' ? map.wrapLatLng(event.latlng) : event.latlng;
      const rounded = normalizeAndRound(wrapped.lat, wrapped.lng);
      if (rounded) onSelectLocation(rounded);
    },
  });

  return null;
}

/**
 * Lienzo Leaflet interactivo para elegir una zona aproximada con círculo de radio (`ssr: false`).
 * Nunca usa estilos inline y redondea siempre las coordenadas a ~100 m (RNF-09).
 */
export function AreaPickerCanvas({
  center,
  radiusMeters,
  recenterSeq,
  onSelectLocation,
}: AreaPickerCanvasProps) {
  const tilesUrl = useMemo(
    () =>
      getMapTilesUrl(process.env.NEXT_PUBLIC_MAP_TILES_URL, process.env.NODE_ENV === 'development'),
    [],
  );
  const centerIcon = useMemo(() => buildAreaCenterIcon(), []);

  return (
    <MapContainer
      center={toLeafletLatLng(center)}
      zoom={Math.min(DEFAULT_MAP_ZOOM, zoomForRadius(radiusMeters))}
      scrollWheelZoom
      className="size-full"
    >
      <TileLayer
        url={tilesUrl}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />

      <AreaMapController
        center={center}
        radiusMeters={radiusMeters}
        recenterSeq={recenterSeq}
        onSelectLocation={onSelectLocation}
      />

      <Circle
        center={toLeafletLatLng(center)}
        radius={radiusMeters}
        interactive={false}
        className="cartio-map-radius"
      />

      <Marker
        position={toLeafletLatLng(center)}
        icon={centerIcon}
        draggable
        keyboard
        alt="Centro aproximado de la zona"
        title="Centro aproximado de la zona"
        eventHandlers={{
          dragend: (event) => {
            const marker = event.target as L.Marker;
            const latlng = marker.getLatLng();
            const rounded = normalizeAndRound(latlng.lat, latlng.lng);
            if (rounded) onSelectLocation(rounded);
          },
        }}
      />
    </MapContainer>
  );
}
