import { roundLocationTo100m, type MerchantLocation } from '@cartio/shared';

import { distanceMetersBetween } from './map';

export const AREA_RADIUS_OPTIONS_METERS = [1000, 2000, 5000, 10000] as const;
export type AreaRadiusMeters = (typeof AREA_RADIUS_OPTIONS_METERS)[number];
export const DEFAULT_MANUAL_AREA_RADIUS_METERS: AreaRadiusMeters = 2000;

export type CorrientesZone = {
  slug: string;
  name: string;
  /** Centro aproximado redondeado a ~100 m (RNF-09). */
  center: MerchantLocation;
  /** Radio orientativo para reconocer si una coordenada cae dentro de esta zona. */
  zoneRadiusMeters: number;
};

// Mismas 12 zonas reales de Corrientes capital que `apps/api/src/db/seed/catalog/places.ts`
// (atribución OpenStreetMap ODbL en docs/demo-data.md). Mantener en sincronía si cambia el seed;
// si se comparte entre workspaces en un ticket futuro, mover el catálogo base a `@cartio/shared`.
export const CORRIENTES_ZONES: readonly CorrientesZone[] = [
  {
    slug: 'centro',
    name: 'Centro',
    center: roundLocationTo100m({ latitude: -27.4685, longitude: -58.8365 }),
    zoneRadiusMeters: 900,
  },
  {
    slug: 'peatonal-junin',
    name: 'Peatonal Junín',
    center: roundLocationTo100m({ latitude: -27.4678, longitude: -58.835 }),
    zoneRadiusMeters: 500,
  },
  {
    slug: 'costanera-norte',
    name: 'Costanera Norte',
    center: roundLocationTo100m({ latitude: -27.4663, longitude: -58.8495 }),
    zoneRadiusMeters: 900,
  },
  {
    slug: 'costanera-sur',
    name: 'Costanera Sur',
    center: roundLocationTo100m({ latitude: -27.4795, longitude: -58.8535 }),
    zoneRadiusMeters: 1000,
  },
  {
    slug: 'plaza-25-de-mayo',
    name: 'Plaza 25 de Mayo',
    center: roundLocationTo100m({ latitude: -27.4651, longitude: -58.8442 }),
    zoneRadiusMeters: 450,
  },
  {
    slug: 'plaza-cabral',
    name: 'Plaza Cabral',
    center: roundLocationTo100m({ latitude: -27.4677, longitude: -58.8364 }),
    zoneRadiusMeters: 400,
  },
  {
    slug: 'parque-camba-cua',
    name: 'Parque Cambá Cuá',
    center: roundLocationTo100m({ latitude: -27.4648, longitude: -58.8473 }),
    zoneRadiusMeters: 600,
  },
  {
    slug: 'barrio-camba-cua',
    name: 'Barrio Cambá Cuá',
    center: roundLocationTo100m({ latitude: -27.462, longitude: -58.843 }),
    zoneRadiusMeters: 750,
  },
  {
    slug: 'barrio-libertad',
    name: 'Barrio Libertad',
    center: roundLocationTo100m({ latitude: -27.462, longitude: -58.8363 }),
    zoneRadiusMeters: 750,
  },
  {
    slug: 'barrio-san-benito',
    name: 'Barrio San Benito',
    center: roundLocationTo100m({ latitude: -27.4852, longitude: -58.8403 }),
    zoneRadiusMeters: 900,
  },
  {
    slug: 'puente-general-belgrano',
    name: 'Puente General Belgrano',
    center: roundLocationTo100m({ latitude: -27.4753, longitude: -58.8576 }),
    zoneRadiusMeters: 800,
  },
  {
    slug: 'terminal-de-omnibus',
    name: 'Terminal de Ómnibus',
    center: roundLocationTo100m({ latitude: -27.4982, longitude: -58.813 }),
    zoneRadiusMeters: 1200,
  },
] as const;

export type AreaSelectionSource = 'none' | 'gps' | 'zone' | 'map';

export type ApproximateAreaSummary = {
  shortLabel: string;
  fullLabel: string;
  matchedZoneSlug: string | null;
};

/** Formatea un radio en metros como kilómetros en español rioplatense (ej. `1,5 km`). */
export function formatRadiusKm(meters: number): string {
  const km = meters / 1000;
  const formatted = Number.isInteger(km) ? String(km) : km.toFixed(1).replace('.', ',');
  return `${formatted} km`;
}

/** Busca una zona por su slug exacto. */
export function findCorrientesZone(slug: string | undefined): CorrientesZone | undefined {
  if (!slug) return undefined;
  return CORRIENTES_ZONES.find((zone) => zone.slug === slug);
}

/**
 * Devuelve una etiqueta aproximada de la zona sin mostrar nunca direcciones exactas ni llamar a
 * servicios externos de geocodificación (RNF-09, Ley 25.326).
 */
export function describeApproximateArea({
  location,
  radiusMeters,
  source,
  zoneSlug,
}: {
  location: MerchantLocation | null;
  radiusMeters: number;
  source: AreaSelectionSource;
  zoneSlug?: string | undefined;
}): ApproximateAreaSummary {
  if (location === null || source === 'none') {
    return {
      shortLabel: 'Elegir zona',
      fullLabel: 'Corrientes · Elegir zona',
      matchedZoneSlug: null,
    };
  }

  const radiusText = formatRadiusKm(radiusMeters);

  if (source === 'zone') {
    const selected = findCorrientesZone(zoneSlug);
    if (selected) {
      return {
        shortLabel: selected.name,
        fullLabel: `${selected.name} · ${radiusText}`,
        matchedZoneSlug: selected.slug,
      };
    }
  }

  let nearest: { zone: CorrientesZone; distance: number } | null = null;
  for (const zone of CORRIENTES_ZONES) {
    const distance = distanceMetersBetween(location, zone.center);
    if (!nearest || distance < nearest.distance) {
      nearest = { zone, distance };
    }
  }

  if (nearest && nearest.distance <= nearest.zone.zoneRadiusMeters) {
    return {
      shortLabel: nearest.zone.name,
      fullLabel: `${nearest.zone.name} · ${radiusText}`,
      matchedZoneSlug: nearest.zone.slug,
    };
  }

  if (nearest && nearest.distance <= 1800) {
    const nearLabel = `Cerca de ${nearest.zone.name}`;
    return {
      shortLabel: nearLabel,
      fullLabel: `${nearLabel} · ${radiusText}`,
      matchedZoneSlug: null,
    };
  }

  const fallback = source === 'gps' ? 'Tu zona actual' : 'Zona en mapa';
  return {
    shortLabel: fallback,
    fullLabel: `${fallback} · ${radiusText}`,
    matchedZoneSlug: null,
  };
}
