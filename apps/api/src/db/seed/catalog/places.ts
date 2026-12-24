// Lugares y zonas reales de Corrientes capital (#325). Coordenadas tomadas de OpenStreetMap
// (Nominatim, atribución ODbL en docs/demo-data.md) para búsquedas por zona del asistente.

export interface PlaceSeed {
  slug: string;
  name: string;
  aliases: readonly string[];
  /** Coordenadas WGS 84; en la base van como (lon, lat). */
  lat: number;
  lon: number;
  radiusMeters: number;
}

export const places: readonly PlaceSeed[] = [
  {
    slug: 'costanera-norte',
    name: 'Costanera Norte',
    aliases: ['costanera', 'av costanera', 'costanera general san martín'],
    lat: -27.4663,
    lon: -58.8495,
    radiusMeters: 900,
  },
  {
    slug: 'costanera-sur',
    name: 'Costanera Sur',
    aliases: ['playa arazaty', 'arazaty', 'juan pablo ii'],
    lat: -27.4795,
    lon: -58.8535,
    radiusMeters: 1000,
  },
  {
    slug: 'peatonal-junin',
    name: 'Peatonal Junín',
    aliases: ['junín', 'junin', 'la peatonal'],
    lat: -27.4678,
    lon: -58.835,
    radiusMeters: 500,
  },
  {
    slug: 'centro',
    name: 'Centro',
    aliases: ['microcentro', 'zona centro', 'casco céntrico'],
    lat: -27.4685,
    lon: -58.8365,
    radiusMeters: 900,
  },
  {
    slug: 'plaza-25-de-mayo',
    name: 'Plaza 25 de Mayo',
    aliases: ['25 de mayo', 'plaza principal'],
    lat: -27.4651,
    lon: -58.8442,
    radiusMeters: 450,
  },
  {
    slug: 'plaza-cabral',
    name: 'Plaza Cabral',
    aliases: ['cabral', 'plaza juan bautista cabral'],
    lat: -27.4677,
    lon: -58.8364,
    radiusMeters: 400,
  },
  {
    slug: 'parque-camba-cua',
    name: 'Parque Cambá Cuá',
    aliases: ['parque camba cua', 'cambá cuá'],
    lat: -27.4648,
    lon: -58.8473,
    radiusMeters: 600,
  },
  {
    slug: 'barrio-camba-cua',
    name: 'Barrio Cambá Cuá',
    aliases: ['camba cua', 'b° cambá cuá'],
    lat: -27.462,
    lon: -58.843,
    radiusMeters: 750,
  },
  {
    slug: 'puente-general-belgrano',
    name: 'Puente General Belgrano',
    aliases: ['el puente', 'bajada del puente', 'puente chaco corrientes'],
    lat: -27.4753,
    lon: -58.8576,
    radiusMeters: 800,
  },
  {
    slug: 'barrio-libertad',
    name: 'Barrio Libertad',
    aliases: ['libertad', 'puerto', 'zona puerto'],
    lat: -27.462,
    lon: -58.8363,
    radiusMeters: 750,
  },
  {
    slug: 'barrio-san-benito',
    name: 'Barrio San Benito',
    aliases: ['san benito', 'teniente ibáñez', 'av teniente ibañez'],
    lat: -27.4852,
    lon: -58.8403,
    radiusMeters: 900,
  },
  {
    slug: 'terminal-de-omnibus',
    name: 'Terminal de Ómnibus',
    aliases: ['la terminal', 'terminal', 'av maipú'],
    lat: -27.4982,
    lon: -58.813,
    radiusMeters: 1200,
  },
];
