import { merchantMapResponseSchema, type MerchantMapResponse } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { merchantTypes, openingHours } from '../../src/db/schema/index.ts';
import {
  buildFindInViewportQuery,
  createMerchantMapRepository,
} from '../../src/modules/merchants/merchants-map.repository.ts';
import { createMerchantMapRouter } from '../../src/modules/merchants/merchants-map.routes.ts';
import { createMerchantMapService } from '../../src/modules/merchants/merchants-map.service.ts';
import { createMenuItem, createMerchant } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const mapRoute = '/api/v1/merchants/map';
const problem = /application\/problem\+json/;

const BOUNDS = {
  west: -58.85,
  south: -27.49,
  east: -58.8,
  north: -27.45,
};
// Jueves 2026-12-03 12:00 en Argentina (15:00 UTC).
const THURSDAY_NOON = new Date('2026-12-03T15:00:00.000Z');

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'cafe', name: 'Cafetería' },
    { slug: 'restaurant', name: 'Restaurante' },
  ]);
});
afterAll(async () => db.$client.end());

function setup() {
  const clock = new TestClock(THURSDAY_NOON);
  const service = createMerchantMapService({
    repository: createMerchantMapRepository(db),
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => clock.now(),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchantMap: createMerchantMapRouter(service),
    }),
  );
  const queryMap = async (query: Record<string, string>) => {
    const response = await http.get(mapRoute).query(query).expect(200);
    return merchantMapResponseSchema.parse(response.body);
  };
  return { clock, http, queryMap };
}

const boundsQuery = (bounds = BOUNDS) => ({
  west: String(bounds.west),
  south: String(bounds.south),
  east: String(bounds.east),
  north: String(bounds.north),
});

const slugs = (page: MerchantMapResponse) => page.items.map((item) => item.slug);

const merchant = (slug: string, overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { slug, name: slug, typeSlug: 'cafe', ...overrides });

async function addHours(merchantId: string, ...hours: [number, string, string][]) {
  await db
    .insert(openingHours)
    .values(
      hours.map(([dayOfWeek, opensAt, closesAt]) => ({ merchantId, dayOfWeek, opensAt, closesAt })),
    );
}

describe('viewport del mapa de comercios', () => {
  it('rn24 incluye comercios en el rectángulo y bordes, excluye afuera y desactivados, y respeta ejes (lon, lat)', async () => {
    const context = setup();
    await merchant('center', { location: { x: -58.83, y: -27.47 } });
    await merchant('borde-oeste', { location: { x: BOUNDS.west, y: -27.47 } });
    await merchant('afuera-este', { location: { x: -58.79, y: -27.47 } });
    await merchant('afuera-norte', { location: { x: -58.83, y: -27.44 } });
    await merchant('desactivado', { location: { x: -58.83, y: -27.47 }, active: false });

    const page = await context.queryMap(boundsQuery());
    expect(new Set(slugs(page))).toEqual(new Set(['center', 'borde-oeste']));
    expect(page.truncated).toBe(false);
    const center = page.items.find((item) => item.slug === 'center');
    expect(center?.location).toEqual({ longitude: -58.83, latitude: -27.47 });

    // Si los ejes (lon, lat) estuvieran invertidos en el servidor, esta consulta traería resultados.
    const swapped = await context.queryMap(
      boundsQuery({
        west: BOUNDS.south,
        south: BOUNDS.west,
        east: BOUNDS.north,
        north: BOUNDS.east,
      }),
    );
    expect(swapped.items).toEqual([]);
  });

  it('rn14 y rn15 aplica filtros combinables, excluye Nuevo con minScore y ordena por Puntaje ajustado e id', async () => {
    const context = setup();

    // RN-15: 200 reseñas de 4,6★ le ganan a 3 reseñas de 5,0★ (aunque 5,0 > 4,6 en promedio simple).
    const consolidated = await merchant('cafe-consolidado', {
      location: { x: -58.83, y: -27.47 },
      priceRange: 1,
      scoreSum: 920,
      reviewCount: 200,
    });
    await addHours(consolidated.id, [4, '00:00', '00:00']);
    await createMenuItem(db, consolidated.id, { tags: ['vegan', 'gluten_free'], available: false });

    // Empate exacto con `fewReviewsB` para verificar el desempate determinista por id ascendente.
    const fewReviewsA = await merchant('cafe-pocas-a', {
      id: '00000000-0000-4000-8000-000000000001',
      location: { x: -58.82, y: -27.46 },
      priceRange: 2,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(fewReviewsA.id, [4, '10:00', '18:00']);
    await createMenuItem(db, fewReviewsA.id, { tags: ['vegan', 'gluten_free'] });

    const fewReviewsB = await merchant('cafe-pocas-b', {
      id: '00000000-0000-4000-8000-000000000002',
      location: { x: -58.821, y: -27.461 },
      priceRange: 2,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(fewReviewsB.id, [4, '10:00', '18:00']);
    await createMenuItem(db, fewReviewsB.id, { tags: ['vegan', 'gluten_free'] });

    const brandNew = await merchant('cafe-nuevo', {
      location: { x: -58.822, y: -27.462 },
      priceRange: 1,
      scoreSum: 10,
      reviewCount: 2,
    });
    await addHours(brandNew.id, [4, '00:00', '00:00']);
    await createMenuItem(db, brandNew.id, { tags: ['vegan', 'gluten_free'] });

    const closed = await merchant('cafe-cerrado', {
      location: { x: -58.825, y: -27.465 },
      priceRange: 1,
      scoreSum: 400,
      reviewCount: 200,
    });
    await addHours(closed.id, [4, '18:00', '23:00']);
    await createMenuItem(db, closed.id, { tags: ['vegan', 'gluten_free'] });

    const restaurant = await merchant('resto-otro', {
      typeSlug: 'restaurant',
      location: { x: -58.825, y: -27.465 },
      priceRange: 1,
      scoreSum: 90,
      reviewCount: 20,
    });
    await addHours(restaurant.id, [4, '00:00', '00:00']);
    await createMenuItem(db, restaurant.id, { tags: ['vegan', 'gluten_free'] });

    const filtered = await context.queryMap({
      ...boundsQuery(),
      type: 'cafe',
      openNow: 'true',
      minScore: '3.5',
      priceRange: '1,2',
      tags: 'vegan,gluten_free',
    });

    expect(slugs(filtered)).toEqual(['cafe-consolidado', 'cafe-pocas-a', 'cafe-pocas-b']);
    expect(filtered.items[0]?.averageScore).toBe(4.6);
    expect(filtered.items[0]?.isNew).toBe(false);
    expect(filtered.items[0]?.openNow).toBe(true);

    // Sin minScore sí aparece el comercio "Nuevo" con averageScore: null e isNew: true.
    const withoutMinScore = await context.queryMap({
      ...boundsQuery(),
      type: 'cafe',
      openNow: 'true',
      tags: 'vegan,gluten_free',
    });
    const newItem = withoutMinScore.items.find((item) => item.slug === 'cafe-nuevo');
    expect(newItem?.averageScore).toBeNull();
    expect(newItem?.isNew).toBe(true);
  });

  it('rn40 y rn41 evalúa openNow en hora de Argentina cerca de medianoche y en franjas nocturnas', async () => {
    const context = setup();

    const nightSpot = await merchant('nocturno', { location: { x: -58.83, y: -27.47 } });
    // Jueves 20:00–23:30 y sábado 20:00–02:00 (cierra domingo 02:00 ART exclusivo).
    await addHours(nightSpot.id, [4, '20:00', '23:30'], [6, '20:00', '02:00']);

    // Viernes 01:30 UTC = jueves 22:30 ART (abierto en Argentina, distinto día que UTC).
    context.clock.set(new Date('2026-12-04T01:30:00.000Z'));
    const thursdayNight = await context.queryMap({ ...boundsQuery(), openNow: 'true' });
    expect(slugs(thursdayNight)).toEqual(['nocturno']);

    // Domingo 04:30 UTC = domingo 01:30 ART (franja nocturna del sábado sigue abierta).
    context.clock.set(new Date('2026-12-06T04:30:00.000Z'));
    const saturdayNightOpen = await context.queryMap({ ...boundsQuery(), openNow: 'true' });
    expect(slugs(saturdayNightOpen)).toEqual(['nocturno']);

    // Domingo 05:00 UTC = domingo 02:00 ART (cierre exclusivo).
    context.clock.set(new Date('2026-12-06T05:00:00.000Z'));
    const saturdayNightClosed = await context.queryMap({ ...boundsQuery(), openNow: 'true' });
    expect(slugs(saturdayNightClosed)).toEqual([]);
  });

  it('indica truncated según limit', async () => {
    const context = setup();
    await merchant('uno', { location: { x: -58.83, y: -27.47 }, scoreSum: 20, reviewCount: 4 });
    await merchant('dos', { location: { x: -58.82, y: -27.46 }, scoreSum: 16, reviewCount: 4 });
    await merchant('tres', { location: { x: -58.81, y: -27.48 }, scoreSum: 12, reviewCount: 4 });

    const cut = await context.queryMap({ ...boundsQuery(), limit: '2' });
    expect(cut.items).toHaveLength(2);
    expect(cut.truncated).toBe(true);

    const exact = await context.queryMap({ ...boundsQuery(), limit: '3' });
    expect(exact.items).toHaveLength(3);
    expect(exact.truncated).toBe(false);
  });

  it('rn24 filtra por texto q (con tildes y mayúsculas) y excluye comercios desactivados', async () => {
    const context = setup();
    await merchant('parrilla-fogon', {
      name: 'Parrilla El Fogón',
      address: 'Junín 1290',
      location: { x: -58.83, y: -27.47 },
    });
    await merchant('parrilla-oculta', {
      name: 'Parrilla El Fogón Oculta',
      address: 'Junín 1295',
      location: { x: -58.83, y: -27.47 },
      active: false,
    });
    await merchant('cafe-anden', {
      name: 'Cafetería Andén',
      address: 'San Juan 450',
      location: { x: -58.82, y: -27.46 },
    });

    expect(slugs(await context.queryMap({ ...boundsQuery(), q: 'Junín' }))).toEqual([
      'parrilla-fogon',
    ]);
    expect(slugs(await context.queryMap({ ...boundsQuery(), q: 'San Juan' }))).toEqual([
      'cafe-anden',
    ]);
  });

  it('rechaza con 400 validation_failed rectángulos inválidos, vacíos, área excesiva y límites inválidos', async () => {
    const context = setup();

    for (const invalidQuery of [
      {},
      { ...boundsQuery(), q: '' },
      { ...boundsQuery(), q: '   ' },
      { ...boundsQuery(), q: 'a'.repeat(81) },
      { ...boundsQuery(), west: '' },
      boundsQuery({ west: -58.8, south: -27.49, east: -58.85, north: -27.45 }),
      boundsQuery({ west: -58.85, south: -27.49, east: -58.85, north: -27.45 }),
      boundsQuery({ west: -58.85, south: -27.45, east: -58.8, north: -27.49 }),
      boundsQuery({ west: -58.85, south: -27.49, east: -58.8, north: -27.49 }),
      boundsQuery({ west: -181, south: -27.49, east: -180.5, north: -27.45 }),
      boundsQuery({ west: 179.5, south: -27.49, east: 180.5, north: -27.45 }),
      boundsQuery({ west: -58.85, south: -91, east: -58.8, north: -90.5 }),
      boundsQuery({ west: -59, south: -27.5, east: -57.9, north: -27.4 }),
      boundsQuery({ west: -58.85, south: -28.5, east: -58.8, north: -27.4 }),
      { ...boundsQuery(), limit: '0' },
      { ...boundsQuery(), limit: '201' },
      { ...boundsQuery(), extra: 'no' },
    ]) {
      const response = await context.http.get(mapRoute).query(invalidQuery).expect(400);
      expect(response.headers['content-type']).toMatch(problem);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toMatchObject({ status: 400, code: 'validation_failed' });
    }
  });

  it('fija Cache-Control public max-age=60 sin sesión y no-store con sesión', async () => {
    const context = setup();
    await merchant('center', { location: { x: -58.83, y: -27.47 } });

    const visitor = await context.http.get(mapRoute).query(boundsQuery()).expect(200);
    expect(visitor.headers['cache-control']).toBe('public, max-age=60');
    expect(visitor.headers.vary).toContain('Authorization');
    expect(visitor.headers.vary).toContain('Cookie');

    const withBearer = await context.http
      .get(mapRoute)
      .set('Authorization', 'Bearer token')
      .query(boundsQuery())
      .expect(200);
    expect(withBearer.headers['cache-control']).toBe('no-store');

    const withCookie = await context.http
      .get(mapRoute)
      .set('Cookie', 'cartio_refresh=1')
      .query(boundsQuery())
      .expect(200);
    expect(withCookie.headers['cache-control']).toBe('no-store');
  });

  it('usa el índice espacial ix_merchants_location en el plan de ejecución', async () => {
    await merchant('uno', { location: { x: -58.83, y: -27.47 } });
    await merchant('dos', { location: { x: -58.82, y: -27.46 }, priceRange: 2 });
    await db.execute(sql`ANALYZE merchants`);

    const baseQuery = buildFindInViewportQuery(db, {
      bounds: BOUNDS,
      limit: 100,
    }).toSQL();
    const filteredQuery = buildFindInViewportQuery(db, {
      bounds: BOUNDS,
      type: 'cafe',
      priceRanges: [2],
      limit: 100,
    }).toSQL();

    const client = await db.$client.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_seqscan = off');
      for (const compiled of [baseQuery, filteredQuery]) {
        const { rows } = await client.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN (FORMAT TEXT) ${compiled.sql}`,
          compiled.params,
        );
        const planText = rows.map((row) => row['QUERY PLAN']).join('\n');
        expect(planText).toMatch(/Index Scan|Bitmap Index Scan/);
        expect(planText).toMatch(/\bix_merchants_location\b/);
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });
});
