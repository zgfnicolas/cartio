import { homeHighlightsResponseSchema } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { createHomeRouter } from '../../src/modules/home/home.routes.ts';
import { createHomeService } from '../../src/modules/home/home.service.ts';
import { createMenuHighlightsRepository } from '../../src/modules/menu/menu-highlights.repository.ts';
import { createMenuHighlightsService } from '../../src/modules/menu/menu-highlights.service.ts';
import { createMerchantHighlightsRepository } from '../../src/modules/merchants/merchants-highlights.repository.ts';
import { createMerchantHighlightsService } from '../../src/modules/merchants/merchants-highlights.service.ts';
import { createMenuItem, createMerchant } from '../support/fixtures.ts';
import { openingHours, rewards } from '../../src/db/schema/index.ts';

const db = createDb(inject('databaseUrl'));
const endpoint = '/api/v1/home/highlights';

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

function setup(now?: Date) {
  const storage = { publicUrl: (path: string) => `https://storage.example.test/${path}` };
  const service = createHomeService({
    ...(now ? { now: () => now } : {}),
    merchants: createMerchantHighlightsService({
      repository: createMerchantHighlightsRepository(db),
      storage,
    }),
    menu: createMenuHighlightsService({
      repository: createMenuHighlightsRepository(db),
      storage,
    }),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      home: createHomeRouter(service),
    }),
  );
  const get = async () => {
    const response = await http.get(endpoint).expect(200);
    return homeHighlightsResponseSchema.parse(response.body);
  };
  return { http, get };
}

// El tipo tiene que ser uno del catálogo compartido, o la respuesta no valida.
async function seedType() {
  await db.execute(
    sql`INSERT INTO merchant_types (slug, name, sort_order) VALUES ('cafe', 'Cafetería', 1)`,
  );
}

const cafe = async (slug: string, scoreSum: number, reviewCount: number, active = true) =>
  createMerchant(db, { slug, name: slug, typeSlug: 'cafe', scoreSum, reviewCount, active });

describe('GET /api/v1/home/highlights', () => {
  beforeEach(seedType);

  it('responde listas vacías sin datos, con caché pública, y rechaza parámetros', async () => {
    const { http } = setup();
    const response = await http.get(endpoint).expect(200);
    expect(response.body).toEqual({ merchants: [], menuItems: [] });
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(response.headers['vary']).toBe('Authorization, Cookie');

    for (const [header, value] of [
      ['Cookie', 'x=1'],
      ['Authorization', 'Bearer token-demo'],
    ] as const) {
      const withSession = await http.get(endpoint).set(header, value).expect(200);
      expect(withSession.headers['cache-control']).toBe('no-store');
    }

    await http
      .get(endpoint)
      .query({ limit: '50' })
      .expect(400)
      .expect('Content-Type', /application\/problem\+json/);
  });

  it('rn15 rn47 con más de 10 comercios con Puntuación visible devuelve 10 y ningún "Nuevo"', async () => {
    for (let index = 0; index < 12; index += 1) {
      await cafe(`con-resenas-${index}`, 30 + index, 10);
    }
    await cafe('nuevo-perfecto', 10, 2);

    const { merchants } = await setup().get();

    expect(merchants.map((item) => item.slug)).toEqual(
      Array.from({ length: 10 }, (_, index) => `con-resenas-${11 - index}`),
    );
  });

  it('rn24 rn47 con menos de 10 completa con los "Nuevo" al final y deja afuera los inactivos', async () => {
    await cafe('bajo', 6, 3);
    await cafe('nuevo-perfecto', 10, 2);
    await cafe('nuevo-sin-resenas', 0, 0);
    await cafe('inactivo', 50, 10, false);

    const { merchants } = await setup().get();

    expect(merchants.map((item) => item.slug)).toEqual([
      'bajo',
      'nuevo-perfecto',
      'nuevo-sin-resenas',
    ]);
  });

  it('rn24 rn26 rn47 trae 2 platos por comercio como máximo y solo los disponibles', async () => {
    const first = await cafe('primero', 45, 10);
    const second = await cafe('segundo', 30, 10);
    const inactive = await cafe('inactivo', 50, 10, false);
    for (const score of [50, 49, 48]) {
      await createMenuItem(db, first.id, {
        name: `primero-${score}`,
        scoreSum: score,
        reviewCount: 10,
      });
    }
    await createMenuItem(db, second.id, { name: 'segundo-30', scoreSum: 30, reviewCount: 10 });
    await createMenuItem(db, second.id, { name: 'segundo-nuevo', scoreSum: 10, reviewCount: 2 });
    const top = { scoreSum: 50, reviewCount: 10 };
    await createMenuItem(db, second.id, { ...top, name: 'agotado', available: false });
    await createMenuItem(db, second.id, { ...top, name: 'archivado', archivedAt: new Date() });
    await createMenuItem(db, inactive.id, { ...top, name: 'de-inactivo' });

    const { menuItems } = await setup().get();

    expect(menuItems.map((item) => item.name)).toEqual([
      'primero-50',
      'primero-49',
      'segundo-30',
      'segundo-nuevo',
    ]);
  });

  it('rn47 corta en 10 platos y desempata por id', async () => {
    const ids: string[] = [];
    for (let index = 0; index < 6; index += 1) {
      const place = await cafe(`local-${index}`, 40, 10);
      for (const suffix of ['a', 'b']) {
        const item = await createMenuItem(db, place.id, {
          name: `plato-${index}${suffix}`,
          scoreSum: 40,
          reviewCount: 10,
        });
        ids.push(item.id);
      }
    }

    const { menuItems } = await setup().get();

    expect(menuItems.map((item) => item.id)).toEqual(ids.toSorted().slice(0, 10));
  });

  it('rn15 rn47 ordena por Puntaje ajustado y no por el promedio', async () => {
    // 5,0 con 3 reseñas queda debajo de 4,8 con 100; el relleno baja el promedio general.
    for (const [slug, scoreSum, reviewCount] of [
      ['pocas', 15, 3],
      ['muchas', 480, 100],
      ['relleno', 200, 100],
    ] as const) {
      const place = await cafe(slug, scoreSum, reviewCount);
      await createMenuItem(db, place.id, { name: `plato-${slug}`, scoreSum, reviewCount });
    }

    const { merchants, menuItems } = await setup().get();

    expect(merchants.map((item) => item.slug)).toEqual(['muchas', 'pocas', 'relleno']);
    expect(menuItems.map((item) => item.name)).toEqual([
      'plato-muchas',
      'plato-pocas',
      'plato-relleno',
    ]);
  });

  it('rn47 un "Nuevo" no desplaza a un plato con Puntuación dentro del tope por comercio', async () => {
    const place = await cafe('local', 40, 10);
    for (const [name, scoreSum, reviewCount] of [
      ['con-resenas-a', 30, 10],
      ['con-resenas-b', 30, 10],
      ['nuevo', 10, 2],
    ] as const) {
      await createMenuItem(db, place.id, { name, scoreSum, reviewCount });
    }

    const { menuItems } = await setup().get();

    expect(menuItems.map((item) => item.name).toSorted()).toEqual([
      'con-resenas-a',
      'con-resenas-b',
    ]);
  });

  it('rn41 rn47 incluye comercios cerrados, con "abierto ahora" y recompensa', async () => {
    const open = await cafe('abierto', 45, 10);
    const closed = await cafe('cerrado', 40, 10);
    // Jueves 2026-12-03 22:30 en Argentina.
    await db
      .insert(openingHours)
      .values({ merchantId: open.id, dayOfWeek: 4, opensAt: '20:00', closesAt: '23:59' });
    const item = await createMenuItem(db, open.id, { name: 'de-abierto' });
    await db
      .insert(rewards)
      .values({ merchantId: open.id, menuItemId: item.id, name: 'Café gratis', stampCost: 5 });
    await createMenuItem(db, closed.id, { name: 'de-cerrado' });

    const { merchants, menuItems } = await setup(new Date('2026-12-04T01:30:00.000Z')).get();

    const reward = { name: 'Café gratis', stampCost: 5 };
    expect(merchants.map((m) => [m.slug, m.openNow, m.featuredReward])).toEqual([
      ['abierto', true, reward],
      ['cerrado', false, null],
    ]);
    expect(
      Object.fromEntries(
        menuItems.map((m) => [m.name, [m.merchant.openNow, m.merchant.featuredReward]]),
      ),
    ).toEqual({ 'de-abierto': [true, reward], 'de-cerrado': [false, null] });
  });
});
