import { merchantListResponseSchema, type MerchantListResponse } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuItems,
  merchantTypes,
  merchants,
  openingHours,
  rewards,
} from '../../src/db/schema/index.ts';
import { isOpenNow } from '../../src/modules/merchants/merchants-hours.rules.ts';
import { createMerchantListingRepository } from '../../src/modules/merchants/merchants-listing.repository.ts';
import { createMerchantListingRouter } from '../../src/modules/merchants/merchants-listing.routes.ts';
import { createMerchantListingService } from '../../src/modules/merchants/merchants-listing.service.ts';
import { adjustedScore, globalAverage } from '../../src/modules/merchants/merchants-score.rules.ts';
import { createMenuItem, createMerchant } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/merchants';
const problem = /application\/problem\+json/;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'cafe', name: 'Cafetería' },
    { slug: 'restaurant', name: 'Restaurante' },
  ]);
});
afterAll(async () => db.$client.end());

// Jueves 2026-12-03 12:00 en Argentina (15:00 UTC).
const THURSDAY_NOON = new Date('2026-12-03T15:00:00.000Z');

function setup() {
  const clock = new TestClock(THURSDAY_NOON);
  const service = createMerchantListingService({
    repository: createMerchantListingRepository(db),
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => clock.now(),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchantListing: createMerchantListingRouter(service),
    }),
  );
  const list = async (query: Record<string, string> = {}) => {
    const response = await http.get(root).query(query).expect(200);
    return merchantListResponseSchema.parse(response.body);
  };
  return { clock, http, list };
}

const slugs = (page: MerchantListResponse) => page.items.map((item) => item.slug);

const merchant = (slug: string, overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { slug, name: slug, typeSlug: 'cafe', ...overrides });

async function addHours(merchantId: string, ...hours: [number, string, string][]) {
  await db
    .insert(openingHours)
    .values(
      hours.map(([dayOfWeek, opensAt, closesAt]) => ({ merchantId, dayOfWeek, opensAt, closesAt })),
    );
}

describe('listado público de comercios', () => {
  it('rn15 ordena por Puntaje ajustado con los "Nuevo" incluidos y nunca muestra desactivados', async () => {
    const context = setup();
    await merchant('pocas-excelentes', { scoreSum: 24, reviewCount: 5 });
    await merchant('muchas-buenas', { scoreSum: 920, reviewCount: 200 });
    await merchant('nuevo-perfecto', { scoreSum: 10, reviewCount: 2 });
    await merchant('sin-resenas-a', { id: '00000000-0000-4000-8000-00000000000a' });
    await merchant('sin-resenas-b', { id: '00000000-0000-4000-8000-00000000000b' });
    await merchant('mala', { scoreSum: 30, reviewCount: 15 });
    await merchant('desactivada', { scoreSum: 500, reviewCount: 100, active: false });

    // C sale de todas las reseñas publicadas de comercios, también de los desactivados.
    const rows = await db.select().from(merchants);
    const average = globalAverage(
      rows.reduce((sum, row) => sum + row.scoreSum, 0),
      rows.reduce((sum, row) => sum + row.reviewCount, 0),
    );
    const expected = rows
      .filter((row) => row.active)
      .map((row) => ({ ...row, score: adjustedScore(row.scoreSum, row.reviewCount, average) }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .map((row) => row.slug);

    const page = await context.list();
    expect(slugs(page)).toEqual(expected);
    expect(slugs(page)).not.toContain('desactivada');
    expect(slugs(page).at(-1)).toBe('mala');
    // Sin reseñas los dos valen exactamente C: desempata el id.
    const tie = slugs(page).indexOf('sin-resenas-a');
    expect(slugs(page)[tie + 1]).toBe('sin-resenas-b');
    expect(page.items.find((item) => item.slug === 'nuevo-perfecto')).toMatchObject({
      isNew: true,
      averageScore: null,
      reviewCount: 2,
    });
    expect(page.nextCursor).toBeNull();
  });

  it('rn14 la Puntuación mínima deja afuera a los "Nuevo" y respeta el redondeo que se muestra', async () => {
    const context = setup();
    await merchant('cuatro-redondeado', { scoreSum: 79, reviewCount: 20 }); // 3,95 → 4,0
    await merchant('tres-nueve', { scoreSum: 77, reviewCount: 20 }); // 3,85 → 3,9
    await merchant('nuevo-cinco', { scoreSum: 10, reviewCount: 2 });
    await merchant('cinco', { scoreSum: 15, reviewCount: 3 });

    const page = await context.list({ minScore: '4' });
    expect(slugs(page).sort()).toEqual(['cinco', 'cuatro-redondeado']);
    expect(page.items.find((item) => item.slug === 'cuatro-redondeado')?.averageScore).toBe(4);
    expect(slugs(await context.list({ minScore: '5' }))).toEqual(['cinco']);
  });

  it('filtra por tipo y por uno o varios rangos de precio', async () => {
    const context = setup();
    await merchant('cafe-barato', { priceRange: 1 });
    await merchant('cafe-caro', { priceRange: 4 });
    await merchant('resto-medio', { typeSlug: 'restaurant', priceRange: 2 });

    expect(slugs(await context.list({ type: 'restaurant' }))).toEqual(['resto-medio']);
    expect(slugs(await context.list({ priceRange: '1,2' })).sort()).toEqual([
      'cafe-barato',
      'resto-medio',
    ]);
    expect(slugs(await context.list({ type: 'cafe', priceRange: '4' }))).toEqual(['cafe-caro']);
  });

  it('rn26 muestra la recompensa activa más accesible de un producto no archivado', async () => {
    const context = setup();
    const withRewards = await merchant('con-recompensas');
    const noRewards = await merchant('sin-recompensas');
    const expensiveItem = await createMenuItem(db, withRewards.id, { name: 'Tostado' });
    const cheaperItem = await createMenuItem(db, withRewards.id, { name: 'Café con leche' });
    const inactiveItem = await createMenuItem(db, withRewards.id, { name: 'Medialuna' });
    const archivedItem = await createMenuItem(db, withRewards.id, {
      name: 'Alfajor',
      archivedAt: THURSDAY_NOON,
    });

    await db.insert(rewards).values([
      {
        merchantId: withRewards.id,
        menuItemId: expensiveItem.id,
        name: 'Tostado gratis',
        stampCost: 10,
      },
      {
        merchantId: withRewards.id,
        menuItemId: cheaperItem.id,
        name: 'Café con leche',
        stampCost: 5,
      },
      {
        merchantId: withRewards.id,
        menuItemId: inactiveItem.id,
        name: 'Medialuna gratis',
        stampCost: 1,
        active: false,
      },
      {
        merchantId: withRewards.id,
        menuItemId: archivedItem.id,
        name: 'Alfajor gratis',
        stampCost: 2,
      },
    ]);

    const page = await context.list();

    expect(page.items.find((item) => item.slug === withRewards.slug)?.featuredReward).toEqual({
      name: 'Café con leche',
      stampCost: 5,
    });
    expect(page.items.find((item) => item.slug === noRewards.slug)?.featuredReward).toBeNull();
  });

  it('filtra por etiquetas: un mismo producto con todas, aunque esté agotado, y nunca archivado', async () => {
    const context = setup();
    const both = await merchant('mismo-plato');
    await createMenuItem(db, both.id, { tags: ['vegan', 'gluten_free'], available: false });
    const split = await merchant('platos-separados');
    const veganDish = await createMenuItem(db, split.id, { tags: ['vegan'] });
    await db.insert(menuItems).values({
      merchantId: split.id,
      categoryId: veganDish.categoryId,
      name: 'Plato sin TACC',
      priceCents: 1500,
      tags: ['gluten_free'],
    });
    const archived = await merchant('archivado');
    await createMenuItem(db, archived.id, {
      tags: ['vegan', 'gluten_free'],
      archivedAt: THURSDAY_NOON,
    });

    expect(slugs(await context.list({ tags: 'vegan,gluten_free' }))).toEqual(['mismo-plato']);
    expect(slugs(await context.list({ tags: 'vegan' })).sort()).toEqual([
      'mismo-plato',
      'platos-separados',
    ]);
    expect(slugs(await context.list({ tags: 'spicy' }))).toEqual([]);
  });

  it('rn40 y rn41 filtra por abierto ahora en hora de Argentina, con la nocturna de ayer y el cierre exclusivo', async () => {
    const context = setup();
    const night = await merchant('nocturno-sabado');
    await addHours(night.id, [6, '20:00', '02:00']);
    const allDay = await merchant('jueves-24h');
    await addHours(allDay.id, [4, '00:00', '00:00']);
    await merchant('sin-horarios');

    expect(slugs(await context.list({ openNow: 'true' }))).toEqual(['jueves-24h']);

    // Domingo 01:30 en Argentina: sigue abierta la franja del sábado.
    context.clock.set(new Date('2026-12-06T04:30:00.000Z'));
    const dawn = await context.list({ openNow: 'true' });
    expect(slugs(dawn)).toEqual(['nocturno-sabado']);
    expect(dawn.items[0]?.openNow).toBe(true);

    // Domingo 02:00 en punto: ya cerró.
    context.clock.set(new Date('2026-12-06T05:00:00.000Z'));
    expect(slugs(await context.list({ openNow: 'true' }))).toEqual([]);
    const all = await context.list();
    expect(all.items.every((item) => !item.openNow)).toBe(true);
  });

  it('rn41 el filtro de abierto ahora en SQL coincide con isOpenNow en toda la semana', async () => {
    const configs: [number, string, string][][] = [
      [[6, '20:00', '02:00']],
      [[0, '00:00', '00:00']],
      [
        [1, '08:00', '13:00'],
        [1, '18:00', '23:30'],
      ],
      [[3, '23:00', '00:30']],
      [
        [5, '22:00', '06:00'],
        [2, '09:15', '09:45'],
      ],
      [[4, '12:00', '12:01']],
      [],
    ];
    const ids: string[] = [];
    for (const [index, hours] of configs.entries()) {
      const created = await merchant(`config-${index}`);
      ids.push(created.id);
      if (hours.length > 0) await addHours(created.id, ...hours);
    }
    const repository = createMerchantListingRepository(db);
    const minutesPerWeek = 7 * 24 * 60;
    // Cada 37 minutos recorre la semana y además prueba los bordes de cada franja.
    const instants = new Set<number>();
    for (let minute = 0; minute < minutesPerWeek; minute += 37) instants.add(minute);
    for (const hours of configs)
      for (const [day, opensAt, closesAt] of hours)
        for (const time of [opensAt, closesAt]) {
          const at = day * 1440 + Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
          for (const delta of [-1, 0, 1, 1440])
            instants.add((at + delta + minutesPerWeek) % minutesPerWeek);
        }

    for (const weekMinute of instants) {
      const rows = await repository.listActive({ openAtWeekMinute: weekMinute, limit: 50 });
      const clock = { dayOfWeek: Math.floor(weekMinute / 1440), minutes: weekMinute % 1440 };
      const expected = configs.flatMap((hours, index) =>
        isOpenNow(
          hours.map(([dayOfWeek, opensAt, closesAt]) => ({ dayOfWeek, opensAt, closesAt })),
          clock,
        )
          ? [ids[index]]
          : [],
      );
      expect(rows.map((row) => row.id).sort(), `minuto ${weekMinute}`).toEqual(expected.sort());
    }
  });

  it('pagina por cursor sin repetidos ni faltantes y rechaza un cursor inválido', async () => {
    const context = setup();
    for (let index = 0; index < 7; index += 1)
      await merchant(`pagina-${index}`, { scoreSum: index * 3, reviewCount: index });

    const full = await context.list({ limit: '50' });
    const walked: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const query: Record<string, string> = { limit: '3', ...(cursor ? { cursor } : {}) };
      const page = await context.list(query);
      walked.push(...slugs(page));
      cursor = page.nextCursor;
      pages += 1;
    } while (cursor);
    expect(pages).toBe(3);
    expect(walked).toEqual(slugs(full));

    const response = await context.http
      .get(root)
      .query({ cursor: 'manipulado' })
      .expect(400)
      .expect('Content-Type', problem);
    expect(response.body).toMatchObject({ code: 'invalid_cursor' });
  });

  it('cachea 60 s solo sin sesión y nunca los errores', async () => {
    const context = setup();
    await merchant('cualquiera');

    const anonymous = await context.http.get(root).expect(200);
    expect(anonymous.headers['cache-control']).toBe('public, max-age=60');
    expect(anonymous.headers.vary).toContain('Authorization');

    const withToken = await context.http.get(root).set('Authorization', 'Bearer x').expect(200);
    expect(withToken.headers['cache-control']).toBe('no-store');
    const withCookie = await context.http.get(root).set('Cookie', 'a=b').expect(200);
    expect(withCookie.headers['cache-control']).toBe('no-store');

    const invalid = await context.http.get(root).query({ limit: '0' }).expect(400);
    expect(invalid.headers['cache-control']).toBe('no-store');
  });

  it('rn14 y rn24 filtra por texto q en nombre, dirección y descripción (con o sin tildes/mayúsculas), excluye desactivados, combina con type y devuelve vacío con solo signos', async () => {
    const context = setup();
    await merchant('parrilla-fogon', {
      name: 'Parrilla El Fogón',
      address: 'Junín 1290',
      description: 'Cortes a las brasas y provoleta',
      typeSlug: 'restaurant',
    });
    await merchant('parrilla-inactiva', {
      name: 'Parrilla Fogón Oculta',
      address: 'Junín 1300',
      description: 'Provoleta',
      typeSlug: 'restaurant',
      active: false,
    });
    await merchant('cafe-anden', {
      name: 'Cafetería Andén',
      address: 'San Juan 450',
      description: 'Café de especialidad y chipá',
      typeSlug: 'cafe',
    });

    expect(slugs(await context.list({ q: 'fogon' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'Fogón' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'parrila' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'junin' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'Junín' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'San Juan' }))).toEqual(['cafe-anden']);
    expect(slugs(await context.list({ q: 'provoleta' }))).toEqual(['parrilla-fogon']);
    expect(slugs(await context.list({ q: 'Junín', type: 'cafe' }))).toEqual([]);
    expect(slugs(await context.list({ q: 'Junín', type: 'restaurant' }))).toEqual([
      'parrilla-fogon',
    ]);
    expect(slugs(await context.list({ q: '!!!' }))).toEqual([]);
  });

  it('rechaza filtros inválidos o desconocidos con validation_failed', async () => {
    const context = setup();
    for (const query of [
      { q: '' },
      { q: '   ' },
      { q: 'a'.repeat(81) },
      { type: 'bar' },
      { minScore: '4.2' },
      { priceRange: '5' },
      { tags: 'keto' },
      { openNow: 'si' },
      { sort: 'name' },
    ]) {
      const response = await context.http
        .get(root)
        .query(query)
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body, JSON.stringify(query)).toMatchObject({ code: 'validation_failed' });
    }
  });
});
