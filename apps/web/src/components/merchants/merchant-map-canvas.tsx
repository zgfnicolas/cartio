'use client';

import type { MerchantLocation, MerchantMapPin } from '@cartio/shared';
import { NEARBY_DEFAULT_RADIUS_METERS } from '@cartio/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { Circle, MapContainer, Marker, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';

import {
  DEFAULT_MAP_ZOOM,
  MAP_MOVE_DEBOUNCE_MS,
  boundsToMapViewport,
  getMapTilesUrl,
  toLeafletLatLng,
  type MapViewport,
} from '@/lib/merchants/map';

import { merchantInitials, merchantLogoTint } from './merchant-logo';

export type RecenterTarget = {
  location: MerchantLocation;
  seq: number;
};

export type MerchantMapCanvasProps = {
  initialCenter: MerchantLocation;
  pins: readonly MerchantMapPin[];
  selectedMerchantId: string | null;
  userLocation: MerchantLocation | null;
  radiusMeters?: number | undefined;
  recenterTarget: RecenterTarget | null;
  onViewportChange: (viewport: MapViewport) => void;
  onSelectPin: (merchantId: string) => void;
  onMapBackgroundClick?: () => void;
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

export function safeLogoUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const isDev = process.env.NODE_ENV === 'development';
    if (parsed.protocol === 'https:' || (isDev && parsed.protocol === 'http:')) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function buildPinIcon(pin: MerchantMapPin, selected: boolean): L.DivIcon {
  const size = selected ? 52 : 40;
  const anchor = size / 2;
  const label = selected ? `${pin.name}, seleccionado` : pin.name;
  const logoUrl = safeLogoUrl(pin.logoUrl);
  const bgClass = selected ? 'bg-orange' : logoUrl ? 'bg-paper' : merchantLogoTint(pin.id);
  const frameClasses = selected
    ? logoUrl
      ? 'size-[52px] border-[3px] p-1 shadow-md'
      : 'size-[52px] border-[3px] shadow-md'
    : 'size-10 border-2 shadow-sm';
  const content = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="" aria-hidden="true" class="size-full rounded-full object-cover" />`
    : `<span aria-hidden="true" class="font-display text-xs font-extrabold text-ink">${escapeHtml(merchantInitials(pin.name))}</span>`;

  return L.divIcon({
    className: 'cartio-map-pin',
    iconSize: [size, size],
    iconAnchor: [anchor, anchor],
    html: `<span class="flex ${frameClasses} ${bgClass} items-center justify-center overflow-hidden rounded-full border-ink">${content}<span class="sr-only">${escapeHtml(label)}</span></span>`,
  });
}

export function buildClusterIcon(cluster: { getChildCount(): number }): L.DivIcon {
  const count = cluster.getChildCount();
  const label = count === 1 ? '1 comercio' : `${count} comercios`;
  return L.divIcon({
    className: 'cartio-map-cluster',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: `<span class="flex size-11 items-center justify-center rounded-full border-2 border-ink bg-blue font-mono text-sm font-bold text-paper shadow-sm"><span aria-hidden="true">${count}</span><span class="sr-only">${escapeHtml(label)}</span></span>`,
  });
}

function buildUserLocationIcon(): L.DivIcon {
  return L.divIcon({
    className: 'cartio-map-user-pin',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
    html: '<span aria-hidden="true" class="flex size-5 items-center justify-center rounded-full border-2 border-ink bg-paper p-0.5 shadow-sm"><span class="size-full rounded-full bg-blue"></span></span>',
  });
}

type ViewportControllerProps = {
  recenterTarget: RecenterTarget | null;
  onViewportChange: (viewport: MapViewport) => void;
  onMapBackgroundClick?: (() => void) | undefined;
};

function MapViewportController({
  recenterTarget,
  onViewportChange,
  onMapBackgroundClick,
}: ViewportControllerProps) {
  const map = useMap();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRecenterSeqRef = useRef<number | null>(null);

  useEffect(() => {
    const rafId =
      typeof requestAnimationFrame === 'function'
        ? requestAnimationFrame(() => {
            if (typeof map.invalidateSize === 'function') map.invalidateSize();
            onViewportChange(boundsToMapViewport(map.getBounds()));
          })
        : null;

    onViewportChange(boundsToMapViewport(map.getBounds()));

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && typeof map.getContainer === 'function') {
      const container = map.getContainer();
      if (container) {
        resizeObserver = new ResizeObserver(() => {
          if (typeof map.invalidateSize === 'function') map.invalidateSize();
        });
        resizeObserver.observe(container);
      }
    }

    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [map, onViewportChange]);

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

  const scheduleViewportUpdate = () => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      onViewportChange(boundsToMapViewport(map.getBounds()));
    }, MAP_MOVE_DEBOUNCE_MS);
  };

  useMapEvents({
    moveend: scheduleViewportUpdate,
    zoomend: scheduleViewportUpdate,
    click: () => onMapBackgroundClick?.(),
  });

  return null;
}

/** Lienzo Leaflet con teselas de OpenStreetMap y marcadores agrupados (`ssr: false`). */
export function MerchantMapCanvas({
  initialCenter,
  pins,
  selectedMerchantId,
  userLocation,
  radiusMeters = NEARBY_DEFAULT_RADIUS_METERS,
  recenterTarget,
  onViewportChange,
  onSelectPin,
  onMapBackgroundClick,
}: MerchantMapCanvasProps) {
  const tilesUrl = useMemo(
    () =>
      getMapTilesUrl(process.env.NEXT_PUBLIC_MAP_TILES_URL, process.env.NODE_ENV === 'development'),
    [],
  );
  const userIcon = useMemo(() => buildUserLocationIcon(), []);

  return (
    <MapContainer
      center={toLeafletLatLng(initialCenter)}
      zoom={DEFAULT_MAP_ZOOM}
      scrollWheelZoom
      className="size-full"
    >
      <TileLayer
        url={tilesUrl}
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
      />

      <MapViewportController
        recenterTarget={recenterTarget}
        onViewportChange={onViewportChange}
        onMapBackgroundClick={onMapBackgroundClick}
      />

      {userLocation && (
        <>
          {/* Radio de "Cerca tuyo": el mismo que usa el listado ordenado por cercanía. */}
          <Circle
            center={toLeafletLatLng(userLocation)}
            radius={radiusMeters}
            interactive={false}
            className="cartio-map-radius"
          />
          <Marker
            position={toLeafletLatLng(userLocation)}
            icon={userIcon}
            interactive={false}
            keyboard={false}
            zIndexOffset={400}
          />
        </>
      )}

      <MarkerClusterGroup chunkedLoading iconCreateFunction={buildClusterIcon}>
        {pins.map((pin) => {
          const isSelected = pin.id === selectedMerchantId;
          return (
            <Marker
              key={pin.id}
              position={toLeafletLatLng(pin.location)}
              icon={buildPinIcon(pin, isSelected)}
              alt={isSelected ? `${pin.name}, seleccionado` : pin.name}
              title={pin.name}
              keyboard
              zIndexOffset={isSelected ? 500 : 0}
              eventHandlers={{
                click: () => onSelectPin(pin.id),
              }}
            />
          );
        })}
      </MarkerClusterGroup>
    </MapContainer>
  );
}
