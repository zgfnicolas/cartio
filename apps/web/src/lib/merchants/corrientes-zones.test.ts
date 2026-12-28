import { describe, expect, it } from 'vitest';

import {
  CORRIENTES_ZONES,
  describeApproximateArea,
  findCorrientesZone,
  formatRadiusKm,
} from './corrientes-zones';

describe('corrientes-zones', () => {
  it('incluye las 12 zonas reales de Corrientes capital con coordenadas redondeadas a 3 decimales', () => {
    expect(CORRIENTES_ZONES).toHaveLength(12);
    const slugs = new Set(CORRIENTES_ZONES.map((zone) => zone.slug));
    expect(slugs.size).toBe(12);
    expect(findCorrientesZone('costanera-norte')?.name).toBe('Costanera Norte');
    expect(findCorrientesZone('inexistente')).toBeUndefined();

    for (const zone of CORRIENTES_ZONES) {
      expect(Number(zone.center.latitude.toFixed(3))).toBe(zone.center.latitude);
      expect(Number(zone.center.longitude.toFixed(3))).toBe(zone.center.longitude);
    }
  });

  it('formatea radios en kilómetros con coma decimal rioplatense', () => {
    expect(formatRadiusKm(1000)).toBe('1 km');
    expect(formatRadiusKm(1500)).toBe('1,5 km');
    expect(formatRadiusKm(2000)).toBe('2 km');
    expect(formatRadiusKm(10000)).toBe('10 km');
  });

  it('rnf09 devuelve etiquetas aproximadas de zona sin direcciones exactas', () => {
    expect(describeApproximateArea({ location: null, radiusMeters: 2000, source: 'none' })).toEqual(
      {
        shortLabel: 'Elegir zona',
        fullLabel: 'Corrientes · Elegir zona',
        matchedZoneSlug: null,
      },
    );

    const costanera = findCorrientesZone('costanera-norte')!;
    expect(
      describeApproximateArea({
        location: costanera.center,
        radiusMeters: 2000,
        source: 'zone',
        zoneSlug: 'costanera-norte',
      }),
    ).toEqual({
      shortLabel: 'Costanera Norte',
      fullLabel: 'Costanera Norte · 2 km',
      matchedZoneSlug: 'costanera-norte',
    });

    // Un punto muy cercano a una zona se identifica por ese barrio aproximado.
    expect(
      describeApproximateArea({
        location: { latitude: -27.4664, longitude: -58.8494 },
        radiusMeters: 1000,
        source: 'gps',
      }),
    ).toEqual({
      shortLabel: 'Costanera Norte',
      fullLabel: 'Costanera Norte · 1 km',
      matchedZoneSlug: 'costanera-norte',
    });

    // Un punto en la banda intermedia (entre zoneRadiusMeters y 1800 m) muestra "Cerca de ...".
    // Plaza 25 de Mayo (-27.465, -58.844, radio 450 m); ~800 m al oeste-norte? Mejor ~1,1 km de Terminal (-27.498, -58.813, radio 1200 m -> ~1,5 km al sur).
    expect(
      describeApproximateArea({
        location: { latitude: -27.511, longitude: -58.813 },
        radiusMeters: 2000,
        source: 'map',
      }),
    ).toEqual({
      shortLabel: 'Cerca de Terminal de Ómnibus',
      fullLabel: 'Cerca de Terminal de Ómnibus · 2 km',
      matchedZoneSlug: null,
    });

    // source 'zone' con slug desconocido o ausente cae a la búsqueda por cercanía.
    expect(
      describeApproximateArea({
        location: costanera.center,
        radiusMeters: 2000,
        source: 'zone',
        zoneSlug: 'desconocida',
      }),
    ).toEqual({
      shortLabel: 'Costanera Norte',
      fullLabel: 'Costanera Norte · 2 km',
      matchedZoneSlug: 'costanera-norte',
    });

    // Un punto lejano nunca inventa una dirección: usa un texto genérico.
    expect(
      describeApproximateArea({
        location: { latitude: -27.6, longitude: -58.9 },
        radiusMeters: 5000,
        source: 'map',
      }),
    ).toEqual({
      shortLabel: 'Zona en mapa',
      fullLabel: 'Zona en mapa · 5 km',
      matchedZoneSlug: null,
    });
    expect(
      describeApproximateArea({
        location: { latitude: -27.6, longitude: -58.9 },
        radiusMeters: 5000,
        source: 'gps',
      }),
    ).toEqual({
      shortLabel: 'Tu zona actual',
      fullLabel: 'Tu zona actual · 5 km',
      matchedZoneSlug: null,
    });
  });
});
