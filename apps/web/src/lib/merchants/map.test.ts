import { describe, expect, it } from 'vitest';

import {
  DEFAULT_MAP_CENTER,
  DEFAULT_MAP_TILES_URL,
  boundsToMapViewport,
  distanceMetersBetween,
  getMapTilesUrl,
  isValidViewport,
  isViewportTooWide,
  parseMapCenter,
  roundCoordinate,
  toLeafletLatLng,
  toMerchantMapApiQuery,
} from './map';

describe('parseMapCenter', () => {
  it('lee coordenadas válidas con espacios', () => {
    expect(parseMapCenter(' -34.6037 , -58.3816 ')).toEqual({
      latitude: -34.6037,
      longitude: -58.3816,
    });
  });

  it.each([
    ['sin definir', undefined],
    ['vacío', ''],
    ['sin coma', '-27.4692'],
    ['tres partes', '-27.4692,-58.8306,14'],
    ['latitud vacía', ',-58.8306'],
    ['texto no numérico', 'corrientes,argentina'],
    ['latitud fuera de rango', '-95,-58.8306'],
    ['longitud fuera de rango', '-27.4692,190'],
  ])('si recibe %s vuelve a Corrientes por defecto', (_case, value) => {
    expect(parseMapCenter(value)).toEqual(DEFAULT_MAP_CENTER);
  });
});

describe('getMapTilesUrl', () => {
  it('acepta una plantilla https con {z}/{x}/{y}', () => {
    expect(getMapTilesUrl('https://tiles.ejemplo.com/{z}/{x}/{y}.png')).toBe(
      'https://tiles.ejemplo.com/{z}/{x}/{y}.png',
    );
  });

  it('vuelve a OpenStreetMap si falta algún marcador o el protocolo no es seguro', () => {
    expect(getMapTilesUrl(undefined)).toBe(DEFAULT_MAP_TILES_URL);
    expect(getMapTilesUrl('https://tiles.ejemplo.com/mapa.png')).toBe(DEFAULT_MAP_TILES_URL);
    expect(getMapTilesUrl('http://tiles.ejemplo.com/{z}/{x}/{y}.png', false)).toBe(
      DEFAULT_MAP_TILES_URL,
    );
    expect(getMapTilesUrl('http://127.0.0.1:8080/{z}/{x}/{y}.png', true)).toBe(
      'http://127.0.0.1:8080/{z}/{x}/{y}.png',
    );
    expect(getMapTilesUrl('https://user@tile.openstreetmap.org/{z}/{x}/{y}.png')).toBe(
      DEFAULT_MAP_TILES_URL,
    );
    expect(getMapTilesUrl('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png')).toBe(
      DEFAULT_MAP_TILES_URL,
    );
  });
});

describe('conversiones de coordenadas y viewport', () => {
  it('convierte de { longitude, latitude } a [latitude, longitude] para Leaflet', () => {
    expect(toLeafletLatLng({ longitude: -58.8306, latitude: -27.4692 })).toEqual([
      -27.4692, -58.8306,
    ]);
  });

  it('redondea y acota los bordes del mapa a 4 decimales dentro del rango válido', () => {
    const viewport = boundsToMapViewport({
      getWest: () => -185.1234,
      getSouth: () => -95.9876,
      getEast: () => 185.1111,
      getNorth: () => 95.0049,
    });
    expect(roundCoordinate(-27.46924)).toBe(-27.4692);
    expect(viewport).toEqual({
      west: -180,
      south: -90,
      east: 180,
      north: 90,
    });
  });

  it('detecta viewports demasiado anchos (> 1° en latitud o longitud) o invertidos', () => {
    expect(isViewportTooWide({ west: -59, south: -28, east: -58, north: -27 })).toBe(false);
    expect(isViewportTooWide({ west: -59.5, south: -28, east: -58, north: -27 })).toBe(true);
    expect(isViewportTooWide({ west: -59, south: -28.5, east: -58, north: -27 })).toBe(true);
    expect(isValidViewport({ west: -58.9, south: -27.5, east: -58.8, north: -27.4 })).toBe(true);
    expect(isValidViewport({ west: -58.8, south: -27.5, east: -58.9, north: -27.4 })).toBe(false);
    expect(isValidViewport({ west: -58.9, south: -27.4, east: -58.8, north: -27.5 })).toBe(false);
    expect(isValidViewport({ west: -58.8, south: -27.5, east: -58.8, north: -27.4 })).toBe(false);
    expect(isValidViewport({ west: -59.5, south: -27.5, east: -58.4, north: -27.4 })).toBe(false);
  });
});

describe('toMerchantMapApiQuery', () => {
  it('combina filtros activos (incluido q) y bordes del viewport en orden estable', () => {
    const query = toMerchantMapApiQuery(
      { q: 'Junín', type: 'cafe', openNow: true, minScore: 4, priceRange: [2, 1] },
      { west: -58.85, south: -27.48, east: -58.81, north: -27.45 },
    );
    expect(query).toBe(
      '?q=Jun%C3%ADn&type=cafe&openNow=true&minScore=4&priceRange=1%2C2&west=-58.85&south=-27.48&east=-58.81&north=-27.45',
    );
  });
});

describe('distanceMetersBetween', () => {
  it('devuelve 0 para el mismo punto y calcula distancias reales en metros', () => {
    expect(distanceMetersBetween(DEFAULT_MAP_CENTER, DEFAULT_MAP_CENTER)).toBe(0);

    // ~10 cuadras en Corrientes (~1,1 km).
    const meters = distanceMetersBetween(
      { latitude: -27.4692, longitude: -58.8306 },
      { latitude: -27.4592, longitude: -58.8306 },
    );
    expect(meters).toBeGreaterThan(1050);
    expect(meters).toBeLessThan(1150);
  });
});
