import {
  MAP_MAX_SPAN_DEGREES,
  merchantLocationSchema,
  type MerchantLocation,
} from '@cartio/shared';

import { serializeMerchantFilters, type MerchantFilters } from './filters';

/** Centro por defecto del mapa (Corrientes), cuando no hay ubicación ni configuración válida. */
export const DEFAULT_MAP_CENTER: MerchantLocation = {
  latitude: -27.4692,
  longitude: -58.8306,
};

export const DEFAULT_MAP_ZOOM = 14;
export const DEFAULT_MAP_TILES_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const MAP_MOVE_DEBOUNCE_MS = 250;

export type MapViewport = {
  west: number;
  south: number;
  east: number;
  north: number;
};

/** Coordenadas en el orden de Leaflet `[latitude, longitude]`. */
export type LeafletLatLngTuple = [number, number];

/** Parsea `"lat,lng"` (como `NEXT_PUBLIC_MAP_CENTER`), o devuelve el centro de Corrientes. */
export function parseMapCenter(raw: string | undefined): MerchantLocation {
  if (!raw) return DEFAULT_MAP_CENTER;
  const parts = raw.split(',');
  if (parts.length !== 2) return DEFAULT_MAP_CENTER;
  const latRaw = parts[0]?.trim() ?? '';
  const lngRaw = parts[1]?.trim() ?? '';
  if (latRaw === '' || lngRaw === '') return DEFAULT_MAP_CENTER;

  const parsed = merchantLocationSchema.safeParse({
    latitude: Number(latRaw),
    longitude: Number(lngRaw),
  });
  return parsed.success ? parsed.data : DEFAULT_MAP_CENTER;
}

const PLAIN_HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

/**
 * Valida la URL de teselas (`NEXT_PUBLIC_MAP_TILES_URL`). En producción exige `https:`; en
 * desarrollo acepta `http:` por si se usa un servidor local de mapas. Alinea las reglas de
 * seguridad con `parseTileOrigin` (sin credenciales ni comodines de host).
 */
export function getMapTilesUrl(raw: string | undefined, isDev = false): string {
  if (!raw) return DEFAULT_MAP_TILES_URL;
  const trimmed = raw.trim();
  if (!trimmed.includes('{z}') || !trimmed.includes('{x}') || !trimmed.includes('{y}')) {
    return DEFAULT_MAP_TILES_URL;
  }
  try {
    const url = new URL(trimmed);
    const allowedProtocol = url.protocol === 'https:' || (isDev && url.protocol === 'http:');
    if (
      !allowedProtocol ||
      !PLAIN_HOST_PATTERN.test(url.hostname) ||
      url.username !== '' ||
      url.password !== ''
    ) {
      return DEFAULT_MAP_TILES_URL;
    }
    return trimmed;
  } catch {
    return DEFAULT_MAP_TILES_URL;
  }
}

/** Único punto de conversión de `{ longitude, latitude }` (API/PostGIS) a `[lat, lng]` (Leaflet). */
export function toLeafletLatLng(location: MerchantLocation): LeafletLatLngTuple {
  return [location.latitude, location.longitude];
}

/** Redondea una coordenada a 4 decimales (~11 m) para mejorar el acierto de caché del viewport. */
export function roundCoordinate(value: number): number {
  return Math.round(value * 10_000) / 10_000;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export type MapBoundsLike = {
  getWest(): number;
  getSouth(): number;
  getEast(): number;
  getNorth(): number;
};

/** Convierte los bordes de Leaflet al viewport de la API acotado y redondeado a 4 decimales. */
export function boundsToMapViewport(bounds: MapBoundsLike): MapViewport {
  return {
    west: roundCoordinate(clamp(bounds.getWest(), -180, 180)),
    south: roundCoordinate(clamp(bounds.getSouth(), -90, 90)),
    east: roundCoordinate(clamp(bounds.getEast(), -180, 180)),
    north: roundCoordinate(clamp(bounds.getNorth(), -90, 90)),
  };
}

/** Indica si el área visible excede `MAP_MAX_SPAN_DEGREES` (1°) que acepta la API. */
export function isViewportTooWide(viewport: MapViewport): boolean {
  return (
    viewport.east - viewport.west > MAP_MAX_SPAN_DEGREES ||
    viewport.north - viewport.south > MAP_MAX_SPAN_DEGREES
  );
}

/** Valida que los bordes estén ordenados y dentro del span máximo permitido por la API. */
export function isValidViewport(viewport: MapViewport): boolean {
  return (
    viewport.west < viewport.east && viewport.south < viewport.north && !isViewportTooWide(viewport)
  );
}

/** Arma el query string para `GET /api/v1/merchants/map` combinando filtros y bordes. */
export function toMerchantMapApiQuery(filters: MerchantFilters, viewport: MapViewport): string {
  const params = serializeMerchantFilters(filters);
  params.set('west', String(viewport.west));
  params.set('south', String(viewport.south));
  params.set('east', String(viewport.east));
  params.set('north', String(viewport.north));
  return `?${params.toString()}`;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/** Distancia aproximada en metros entre dos coordenadas usando la fórmula de Haversine. */
export function distanceMetersBetween(from: MerchantLocation, to: MerchantLocation): number {
  const dLat = toRadians(to.latitude - from.latitude);
  const dLon = toRadians(to.longitude - from.longitude);
  const lat1 = toRadians(from.latitude);
  const lat2 = toRadians(to.latitude);

  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_METERS * c);
}
