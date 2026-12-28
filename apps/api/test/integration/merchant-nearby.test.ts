import { nearbyMerchantsResponseSchema, type NearbyMerchantsResponse } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import pino from 'pino';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { menuItems, merchantTypes, merchants, openingHours } from '../../src/db/schema/index.ts';
import {
  buildFindNearbyQuery,
  createMerchantNearbyRepository,
} from '../../src/modules/merchants/merchants-nearby.repository.ts';
import { createMerchantNearbyRouter } from '../../src/modules/merchants/merchants-nearby.routes.ts';
import { createMerchantNearbyService } from '../../src/modules/merchants/merchants-nearby.service.ts';
import { createMenuItem, createMerchant } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const nearbyRoute = '/api/v1/merchants/nearby';
const problem = /application\/problem\+json/;

// Plaza 25 de Mayo, Corrientes capital (ya redondeado a 3 decimales).
const ORIGIN = { longitude: -58.834, latitude: -27.469 };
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

async function pointAt(
  origin: { longitude: number; latitude: number },
  meters: number,
  azimuthRadians = 0,
) {
  const { rows } = await db.execute<{ x: number; y: number }>(sql`
    SELECT ST_X(projected) AS x, ST_Y(projected) AS y
    FROM (
      SELECT ST_Project(
        ST_SetSRID(ST_MakePoint(${origin.longitude}, ${origin.latitude}), 4326)::geography,
        ${meters}::float8,
        ${azimuthRadians}::float8
      )::geometry AS projected
    ) AS point
  `);
  const [row] = rows;
  if (!row) throw new Error('No se generó el punto de prueba');
  return { x: Number(row.x), y: Number(row.y) };
}

function setup() {
  const clock = new TestClock(THURSDAY_NOON);
  const requestLogs: string[] = [];
  const requestLogger = pino(
    { level: 'info' },
    { write: (line: string) => requestLogs.push(line) },
  );
  const service = createMerchantNearbyService({
    repository: createMerchantNearbyRepository(db),
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => clock.now(),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      requestLogger,
      merchantNearby: createMerchantNearbyRouter(service),
    }),
  );
  const search = async (body: Record<string, unknown>) => {
    const response = await http.post(nearbyRoute).send(body).expect(200);
    return nearbyMerchantsResponseSchema.parse(response.body);
  };
  return { clock, http, search, requestLogs };
}

const slugs = (page: NearbyMerchantsResponse) => page.items.map((item) => item.slug);

const merchant = (slug: string, overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { slug, name: slug, typeSlug: 'cafe', ...overrides });

async function addHours(merchantId: string, ...hours: [number, string, string][]) {
  await db
    .insert(openingHours)
    .values(
      hours.map(([dayOfWeek, opensAt, closesAt]) => ({ merchantId, dayOfWeek, opensAt, closesAt })),
    );
}

describe('búsqueda de comercios por cercanía', () => {
  it('rn24 ordena por distancia en metros, respeta ejes (lon, lat), corta por radio y excluye desactivados', async () => {
    const context = setup();
    await merchant('medio', { location: await pointAt(ORIGIN, 850, 1.1) });
    await merchant('en-origen', { location: { x: ORIGIN.longitude, y: ORIGIN.latitude } });
    await merchant('cerca', { location: await pointAt(ORIGIN, 200, 0.2) });
    await merchant('borde-dentro', { location: await pointAt(ORIGIN, 2995, 2.4) });
    await merchant('borde-fuera', { location: await pointAt(ORIGIN, 3005, 0.7) });
    await merchant('desactivado', {
      location: await pointAt(ORIGIN, 50),
      active: false,
    });

    const page = await context.search({ location: ORIGIN, radiusMeters: 3000 });
    expect(slugs(page)).toEqual(['en-origen', 'cerca', 'medio', 'borde-dentro']);
    expect(page.items[0]?.distanceMeters).toBe(0);
    expect(Math.abs((page.items[1]?.distanceMeters ?? -1) - 200)).toBeLessThanOrEqual(5);
    expect(Math.abs((page.items[2]?.distanceMeters ?? -1) - 850)).toBeLessThanOrEqual(5);
    expect(Math.abs((page.items[3]?.distanceMeters ?? -1) - 2995)).toBeLessThanOrEqual(5);
    expect(page.nextCursor).toBeNull();

    // Si los ejes (lon, lat) estuvieran invertidos en el servidor, esta consulta traería resultados.
    const swapped = await context.search({
      location: { longitude: ORIGIN.latitude, latitude: ORIGIN.longitude },
      radiusMeters: 20_000,
    });
    expect(swapped.items).toEqual([]);
  });

  it('rn14, rn40 y rn41 aplica los mismos filtros combinables que el listado público', async () => {
    const context = setup();

    const exactCafe = await merchant('cafe-ideal', {
      location: await pointAt(ORIGIN, 300),
      priceRange: 1,
      scoreSum: 79,
      reviewCount: 20, // 3,95 → 4,0
    });
    await addHours(exactCafe.id, [4, '00:00', '00:00']);
    await createMenuItem(db, exactCafe.id, { tags: ['vegan', 'gluten_free'], available: false });

    const mediumCafe = await merchant('cafe-medio', {
      location: await pointAt(ORIGIN, 550),
      priceRange: 2,
      scoreSum: 15,
      reviewCount: 3, // 5,0
    });
    await addHours(mediumCafe.id, [4, '00:00', '00:00']);
    await createMenuItem(db, mediumCafe.id, { tags: ['vegan', 'gluten_free'] });

    const expensiveCafe = await merchant('cafe-caro', {
      location: await pointAt(ORIGIN, 180),
      priceRange: 3,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(expensiveCafe.id, [4, '00:00', '00:00']);
    await createMenuItem(db, expensiveCafe.id, { tags: ['vegan', 'gluten_free'] });

    const lowScore = await merchant('cafe-bajo', {
      location: await pointAt(ORIGIN, 150),
      priceRange: 1,
      scoreSum: 77,
      reviewCount: 20, // 3,85 → 3,9
    });
    await addHours(lowScore.id, [4, '00:00', '00:00']);
    await createMenuItem(db, lowScore.id, { tags: ['vegan', 'gluten_free'] });

    const isNewMerchant = await merchant('cafe-nuevo', {
      location: await pointAt(ORIGIN, 100),
      priceRange: 1,
      scoreSum: 10,
      reviewCount: 2, // Nuevo
    });
    await addHours(isNewMerchant.id, [4, '00:00', '00:00']);
    await createMenuItem(db, isNewMerchant.id, { tags: ['vegan', 'gluten_free'] });

    const archivedTagMerchant = await merchant('cafe-archivado', {
      location: await pointAt(ORIGIN, 120),
      priceRange: 1,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(archivedTagMerchant.id, [4, '00:00', '00:00']);
    await createMenuItem(db, archivedTagMerchant.id, {
      tags: ['vegan', 'gluten_free'],
      archivedAt: THURSDAY_NOON,
    });

    const splitTagsMerchant = await merchant('platos-separados', {
      location: await pointAt(ORIGIN, 140),
      priceRange: 1,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(splitTagsMerchant.id, [4, '00:00', '00:00']);
    const veganItem = await createMenuItem(db, splitTagsMerchant.id, { tags: ['vegan'] });
    await db.insert(menuItems).values({
      merchantId: splitTagsMerchant.id,
      categoryId: veganItem.categoryId,
      name: 'Plato sin TACC',
      priceCents: 1500,
      tags: ['gluten_free'],
    });

    const nightResto = await merchant('resto-nocturno', {
      typeSlug: 'restaurant',
      location: await pointAt(ORIGIN, 450),
      priceRange: 2,
      scoreSum: 15,
      reviewCount: 3,
    });
    await addHours(nightResto.id, [4, '20:00', '23:00'], [6, '20:00', '02:00']);
    await createMenuItem(db, nightResto.id, { tags: ['vegan'] });

    const filtered = await context.search({
      location: ORIGIN,
      type: 'cafe',
      priceRange: [1, 2],
      minScore: 4,
      tags: ['vegan', 'gluten_free'],
      openNow: true,
    });
    expect(slugs(filtered)).toEqual(['cafe-ideal', 'cafe-medio']);
    expect(filtered.items[0]).toMatchObject({ averageScore: 4, isNew: false, openNow: true });
    expect(filtered.items[1]).toMatchObject({ priceRange: 2, openNow: true });

    // Con openNow: false no filtra por horario y devuelve el comercio cerrado con openNow: false.
    const withoutOpenFilter = await context.search({
      location: ORIGIN,
      type: 'restaurant',
      openNow: false,
    });
    expect(slugs(withoutOpenFilter)).toEqual(['resto-nocturno']);
    expect(withoutOpenFilter.items[0]?.openNow).toBe(false);

    // Jueves 20:00 en punto en Argentina: apertura inclusiva.
    context.clock.set(new Date('2026-12-03T23:00:00.000Z'));
    const exactOpen = await context.search({
      location: ORIGIN,
      type: 'restaurant',
      openNow: true,
    });
    expect(slugs(exactOpen)).toEqual(['resto-nocturno']);

    // Jueves 22:30 en Argentina (viernes 01:30 UTC): RN-40 usa el día calendario argentino.
    context.clock.set(new Date('2026-12-04T01:30:00.000Z'));
    const lateThursday = await context.search({
      location: ORIGIN,
      type: 'restaurant',
      openNow: true,
    });
    expect(slugs(lateThursday)).toEqual(['resto-nocturno']);

    // Domingo 01:30 en Argentina: sigue abierta la franja nocturna del sábado.
    context.clock.set(new Date('2026-12-06T04:30:00.000Z'));
    const dawn = await context.search({ location: ORIGIN, type: 'restaurant', openNow: true });
    expect(slugs(dawn)).toEqual(['resto-nocturno']);
    expect(dawn.items[0]?.openNow).toBe(true);

    // Domingo 02:00 en punto: cierre exclusivo.
    context.clock.set(new Date('2026-12-06T05:00:00.000Z'));
    const closed = await context.search({ location: ORIGIN, type: 'restaurant', openNow: true });
    expect(closed.items).toEqual([]);
  });

  it('pagina por cursor sin repetidos ni faltantes, desempata por id y rechaza un cursor inválido', async () => {
    const context = setup();
    await merchant('en-origen', { location: { x: ORIGIN.longitude, y: ORIGIN.latitude } });

    const tieLocation = await pointAt(ORIGIN, 350, 0.5);
    await merchant('empate-b', {
      id: '00000000-0000-4000-8000-00000000000b',
      location: tieLocation,
    });
    await merchant('empate-a', {
      id: '00000000-0000-4000-8000-00000000000a',
      location: tieLocation,
    });

    // Dos distancias que redondean al mismo entero (500 m) con id inverso: el cursor usa exactitud.
    await merchant('casi-500-lejos', {
      id: '00000000-0000-4000-8000-000000000001',
      location: await pointAt(ORIGIN, 500.4, 1.2),
    });
    await merchant('casi-500-cerca', {
      id: '00000000-0000-4000-8000-00000000000f',
      location: await pointAt(ORIGIN, 500.1, 1.2),
    });

    for (let index = 0; index < 3; index += 1) {
      await merchant(`comercio-${index}`, {
        location: await pointAt(ORIGIN, (index + 1) * 700, index * 0.6),
      });
    }

    const full = await context.search({ location: ORIGIN, limit: 50 });
    const fullSlugs = slugs(full);
    expect(fullSlugs).toHaveLength(8);
    expect(full.items[0]).toMatchObject({ slug: 'en-origen', distanceMeters: 0 });

    const tieIndex = fullSlugs.indexOf('empate-a');
    expect(fullSlugs[tieIndex + 1]).toBe('empate-b');

    const roundedTieA = full.items.find((item) => item.slug === 'casi-500-cerca');
    const roundedTieB = full.items.find((item) => item.slug === 'casi-500-lejos');
    expect(roundedTieA?.distanceMeters).toBe(500);
    expect(roundedTieB?.distanceMeters).toBe(500);
    expect(fullSlugs.indexOf('casi-500-cerca')).toBeLessThan(fullSlugs.indexOf('casi-500-lejos'));

    const walked: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const page = await context.search({
        location: ORIGIN,
        limit: 2,
        ...(cursor ? { cursor } : {}),
      });
      walked.push(...slugs(page));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);

    expect(pages).toBe(4);
    expect(walked).toEqual(fullSlugs);

    const invalid = await context.http
      .post(nearbyRoute)
      .send({ location: ORIGIN, cursor: 'manipulado' })
      .expect(400)
      .expect('Content-Type', problem);
    expect(invalid.body).toMatchObject({ code: 'invalid_cursor' });
  });

  it('redondea la ubicación a ~100 m antes de consultar', async () => {
    const context = setup();
    await merchant('punto-a', { location: await pointAt(ORIGIN, 350, 0.3) });
    await merchant('punto-b', { location: await pointAt(ORIGIN, 900, 1.9) });

    const first = await context.search({
      location: { longitude: -58.83412, latitude: -27.46921 },
    });
    const second = await context.search({
      location: { longitude: -58.83389, latitude: -27.46879 },
    });
    expect(slugs(first)).toEqual(['punto-a', 'punto-b']);
    expect(first).toEqual(second);
  });

  it('responde siempre Cache-Control no-store con o sin sesión y en errores', async () => {
    const context = setup();
    await merchant('cualquiera', { location: await pointAt(ORIGIN, 200) });

    const anonymous = await context.http.post(nearbyRoute).send({ location: ORIGIN }).expect(200);
    expect(anonymous.headers['cache-control']).toBe('no-store');

    const withToken = await context.http
      .post(nearbyRoute)
      .set('Authorization', 'Bearer x')
      .send({ location: ORIGIN })
      .expect(200);
    expect(withToken.headers['cache-control']).toBe('no-store');

    const withCookie = await context.http
      .post(nearbyRoute)
      .set('Cookie', 'a=b')
      .send({ location: ORIGIN })
      .expect(200);
    expect(withCookie.headers['cache-control']).toBe('no-store');

    const invalid = await context.http.post(nearbyRoute).send({}).expect(400);
    expect(invalid.headers['cache-control']).toBe('no-store');
  });

  it('rechaza entradas inválidas, cuerpo ausente o campos desconocidos con validation_failed', async () => {
    const context = setup();
    const emptyRequest = await context.http
      .post(nearbyRoute)
      .expect(400)
      .expect('Content-Type', problem);
    expect(emptyRequest.body).toMatchObject({ code: 'validation_failed' });

    for (const payload of [
      {},
      { location: { longitude: ORIGIN.longitude, latitude: 91 } },
      { location: { longitude: -181, latitude: ORIGIN.latitude } },
      { location: ORIGIN, radiusMeters: 99 },
      { location: ORIGIN, radiusMeters: 20_001 },
      { location: ORIGIN, q: '' },
      { location: ORIGIN, q: '   ' },
      { location: ORIGIN, q: 'a'.repeat(81) },
      { location: ORIGIN, minScore: 4.2 },
      { location: ORIGIN, priceRange: [1, 1] },
      { location: ORIGIN, tags: ['keto'] },
      { location: ORIGIN, limit: 0 },
      { location: ORIGIN, sort: 'distance' },
    ]) {
      const response = await context.http
        .post(nearbyRoute)
        .send(payload)
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body, JSON.stringify(payload)).toMatchObject({ code: 'validation_failed' });
    }
  });

  it('usa el índice GiST ix_merchants_location_geography en la consulta real base y con filtros/cursor', async () => {
    const inserted = await db
      .insert(merchants)
      .values([
        ...Array.from({ length: 120 }, (_, index) => ({
          name: `Indexado ${index}`,
          slug: `indexado-${index}`,
          typeSlug: index % 2 === 0 ? 'cafe' : 'restaurant',
          address: `Calle ${index}`,
          location: {
            x: ORIGIN.longitude + (index % 12) * 0.01,
            y: ORIGIN.latitude + Math.floor(index / 12) * 0.01,
          },
          priceRange: (index % 3) + 1,
          scoreSum: 15,
          reviewCount: 3,
          active: true,
        })),
        ...Array.from({ length: 5 }, (_, index) => ({
          name: `Inactivo ${index}`,
          slug: `inactivo-${index}`,
          typeSlug: 'cafe',
          address: `Calle inactiva ${index}`,
          location: { x: ORIGIN.longitude, y: ORIGIN.latitude },
          priceRange: 1,
          scoreSum: 15,
          reviewCount: 3,
          active: false,
        })),
      ])
      .returning({ id: merchants.id });
    const first = inserted[0];
    if (!first) throw new Error('No se insertaron comercios para el EXPLAIN');

    await db.execute(sql`ANALYZE merchants`);

    const baseQuery = buildFindNearbyQuery(db, {
      location: ORIGIN,
      radiusMeters: 10_000,
      limit: 20,
    }).toSQL();
    // Con 120 filas de prueba y sin `type` (que tiene índice parcial propio), usa GiST + KNN.
    const cursorQuery = buildFindNearbyQuery(db, {
      location: ORIGIN,
      radiusMeters: 10_000,
      priceRanges: [1, 2],
      minScore: 3,
      cursor: { distanceMetersExact: 100, id: first.id },
      limit: 20,
    }).toSQL();

    const client = await db.$client.connect();
    try {
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_seqscan = off');
      for (const compiled of [baseQuery, cursorQuery]) {
        const { rows } = await client.query<{ 'QUERY PLAN': string }>(
          `EXPLAIN (FORMAT TEXT) ${compiled.sql}`,
          compiled.params,
        );
        const planText = rows.map((row) => row['QUERY PLAN']).join('\n');
        expect(planText).toMatch(/Index Scan|Bitmap Index Scan/);
        expect(planText).toContain('ix_merchants_location_geography');
      }
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('rn24 filtra por texto q (con tildes y mayúsculas) y excluye comercios desactivados', async () => {
    const context = setup();
    await merchant('parrilla-fogon', {
      name: 'Parrilla El Fogón',
      address: 'Junín 1290',
      location: await pointAt(ORIGIN, 200),
    });
    await merchant('parrilla-oculta', {
      name: 'Parrilla El Fogón Oculta',
      address: 'Junín 1295',
      location: await pointAt(ORIGIN, 150),
      active: false,
    });
    await merchant('cafe-anden', {
      name: 'Cafetería Andén',
      address: 'San Juan 450',
      location: await pointAt(ORIGIN, 300),
    });

    expect(slugs(await context.search({ location: ORIGIN, q: 'Junín' }))).toEqual([
      'parrilla-fogon',
    ]);
    expect(slugs(await context.search({ location: ORIGIN, q: 'San Juan' }))).toEqual([
      'cafe-anden',
    ]);
  });

  it('rn42 no expone la ubicación ni el texto libre q (body, query o Referer) en los logs ni en problem+json', async () => {
    const context = setup();
    await merchant('local', { location: await pointAt(ORIGIN, 200) });

    await context.http
      .post(nearbyRoute)
      .set('Referer', 'https://cartio-ar.vercel.app/?q=referer-secreto-abc')
      .send({
        location: { longitude: -58.834123, latitude: -27.469456 },
        q: 'busqueda-secreta-xyz',
      })
      .expect(200);

    const invalidResponse = await context.http
      .post(nearbyRoute)
      .send({ location: { longitude: -58.834123, latitude: 95.654321 }, q: 'busqueda-secreta-xyz' })
      .expect(400);

    const malformedJsonResponse = await context.http
      .post(nearbyRoute)
      .type('json')
      .send('{"location":{"longitude":-58.834123,"latitude":-27.469456},"latitude":-27.469456')
      .expect(400);

    const completedNearbyLogs = context.requestLogs
      .map((line) => JSON.parse(line) as { req?: { url?: string }; res?: { statusCode?: number } })
      .filter((entry) => entry.req?.url === nearbyRoute && entry.res?.statusCode !== undefined);
    expect(completedNearbyLogs.map((entry) => entry.res?.statusCode)).toEqual([200, 400, 400]);

    const logs = context.requestLogs.join('\n');
    const problemBodies =
      JSON.stringify(invalidResponse.body) + JSON.stringify(malformedJsonResponse.body);
    for (const secretValue of [
      '-58.834123',
      '-27.469456',
      '-58.834',
      '-27.469',
      '95.654321',
      'busqueda-secreta-xyz',
      'referer-secreto-abc',
    ]) {
      expect(logs).not.toContain(secretValue);
      expect(problemBodies).not.toContain(secretValue);
    }
  });
});
