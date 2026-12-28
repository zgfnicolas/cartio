import {
  publicMenuItemCatalogResponseSchema,
  type PublicMenuItemCatalogResponse,
} from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchantTypes,
  openingHours,
  rewards,
} from '../../src/db/schema/index.ts';
import { createMenuCatalogRepository } from '../../src/modules/menu/menu-catalog.repository.ts';
import { createMenuCatalogRouter } from '../../src/modules/menu/menu-catalog.routes.ts';
import { createMenuCatalogService } from '../../src/modules/menu/menu-catalog.service.ts';
import { adjustedScore, globalAverage } from '../../src/modules/merchants/merchants-score.rules.ts';
import { createMerchant } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/menu-items';
const problem = /application\/problem\+json/;

// Jueves 2026-12-03 22:30 en Argentina (viernes 2026-12-04 01:30 UTC).
const THURSDAY_LATE_ART = new Date('2026-12-04T01:30:00.000Z');

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'cafe', name: 'Cafetería', sortOrder: 1 },
    { slug: 'restaurant', name: 'Restaurante', sortOrder: 2 },
  ]);
});
afterAll(async () => db.$client.end());

function setup(now: Date = THURSDAY_LATE_ART) {
  const clock = new TestClock(now);
  const service = createMenuCatalogService({
    repository: createMenuCatalogRepository(db),
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => clock.now(),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      menuCatalog: createMenuCatalogRouter(service),
    }),
  );
  const list = async (query: Record<string, string> = {}) => {
    const response = await http.get(root).query(query).expect(200);
    return publicMenuItemCatalogResponseSchema.parse(response.body);
  };
  return { clock, http, list };
}

async function addItem(
  merchantId: string,
  overrides: Omit<typeof menuItems.$inferInsert, 'merchantId' | 'categoryId'> & {
    categoryName?: string;
  },
) {
  const { categoryName = 'Principales', ...itemFields } = overrides;
  const [category] = await db
    .insert(menuCategories)
    .values({ merchantId, name: categoryName })
    .onConflictDoUpdate({
      target: [menuCategories.merchantId, menuCategories.name],
      set: { name: categoryName },
    })
    .returning();
  if (!category) throw new Error('No se pudo crear la categoría de prueba');
  const [item] = await db
    .insert(menuItems)
    .values({ merchantId, categoryId: category.id, ...itemFields })
    .returning();
  if (!item) throw new Error('No se pudo crear el plato de prueba');
  return item;
}

const names = (page: PublicMenuItemCatalogResponse) => page.items.map((item) => item.name);

describe('catálogo público de platos', () => {
  it('rn14 rn15 rn24 rn26 ordena por puntaje ajustado, excluye no disponibles/archivados/inactivos y oculta promedio con < 3 reseñas', async () => {
    const context = setup();
    const active = await createMerchant(db, {
      slug: 'parrilla-sur',
      name: 'Parrilla Sur',
      typeSlug: 'restaurant',
    });
    const inactive = await createMerchant(db, {
      slug: 'parrilla-baja',
      name: 'Parrilla Baja',
      typeSlug: 'restaurant',
      active: false,
    });

    const best = await addItem(active.id, {
      name: 'Bife de chorizo',
      priceCents: 1800000,
      photoUrl: 'menu/bife.jpg',
      scoreSum: 49,
      reviewCount: 10,
    });
    await addItem(active.id, {
      name: 'Ensalada nueva',
      priceCents: 900000,
      scoreSum: 10,
      reviewCount: 2,
    });
    await addItem(active.id, {
      name: 'Empanada regular',
      priceCents: 400000,
      scoreSum: 15,
      reviewCount: 5,
    });
    await addItem(active.id, {
      name: 'Agotado',
      priceCents: 500000,
      available: false,
      scoreSum: 100,
      reviewCount: 20,
    });
    await addItem(active.id, {
      name: 'Archivado',
      priceCents: 500000,
      archivedAt: THURSDAY_LATE_ART,
      scoreSum: 100,
      reviewCount: 20,
    });
    await addItem(inactive.id, {
      name: 'De comercio inactivo',
      priceCents: 500000,
      scoreSum: 100,
      reviewCount: 20,
    });

    const rewardItem = await addItem(active.id, { name: 'Café de cortesía', priceCents: 200000 });
    await db.insert(rewards).values({
      merchantId: active.id,
      menuItemId: rewardItem.id,
      name: 'Café gratis',
      stampCost: 5,
      active: true,
    });

    // RN-15: C sale de todos los productos (incluidos agotados, archivados y de comercios inactivos).
    const allRows = await db.select().from(menuItems);
    const average = globalAverage(
      allRows.reduce((sum, row) => sum + row.scoreSum, 0),
      allRows.reduce((sum, row) => sum + row.reviewCount, 0),
    );
    const expected = allRows
      .filter((row) => row.merchantId === active.id && row.available && row.archivedAt === null)
      .map((row) => ({ ...row, score: adjustedScore(row.scoreSum, row.reviewCount, average) }))
      .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
      .map((row) => row.name);

    const page = await context.list();
    expect(names(page)).toEqual(expected);
    expect(names(page)).not.toContain('Agotado');
    expect(names(page)).not.toContain('Archivado');
    expect(names(page)).not.toContain('De comercio inactivo');
    const bife = page.items.find((item) => item.id === best.id);
    expect(bife).toMatchObject({
      averageScore: 4.9,
      reviewCount: 10,
      isNew: false,
      photoUrl: 'https://storage.example.test/menu/bife.jpg',
      merchant: { featuredReward: { name: 'Café gratis', stampCost: 5 } },
    });
    expect(page.items.find((item) => item.name === 'Ensalada nueva')).toMatchObject({
      averageScore: null,
      reviewCount: 2,
      isNew: true,
    });
  });

  it('rn40 rn41 filtra por texto sin tildes, tipo, etiqueta, precio máximo y abierto ahora cruzando medianoche ART', async () => {
    const context = setup(THURSDAY_LATE_ART); // Jueves 22:30 ART
    const cafe = await createMerchant(db, {
      slug: 'cafe-norte',
      name: 'Café Norte',
      typeSlug: 'cafe',
      priceRange: 1,
    });
    const resto = await createMerchant(db, {
      slug: 'resto-centro',
      name: 'Resto Centro',
      typeSlug: 'restaurant',
      priceRange: 3,
    });
    // Abierto jueves de 20:00 a 01:00 (cruza medianoche ART).
    await db.insert(openingHours).values({
      merchantId: cafe.id,
      dayOfWeek: 4,
      opensAt: '20:00',
      closesAt: '01:00',
    });
    // Cerrado a las 22:30 ART (solo viernes al mediodía).
    await db.insert(openingHours).values({
      merchantId: resto.id,
      dayOfWeek: 5,
      opensAt: '12:00',
      closesAt: '15:00',
    });

    await addItem(cafe.id, {
      name: 'Sándwich vegano',
      categoryName: 'Brunch clásico',
      priceCents: 650000,
      tags: ['vegan', 'gluten_free'],
    });
    await addItem(resto.id, {
      name: 'Bondiola braseada',
      categoryName: 'Parrilla',
      priceCents: 1450000,
      tags: ['popular'],
    });

    expect(names(await context.list({ q: 'sandwich' }))).toEqual(['Sándwich vegano']);
    expect(names(await context.list({ q: 'clasico' }))).toEqual(['Sándwich vegano']);
    expect(names(await context.list({ q: '!!!' }))).toEqual([]);
    expect(names(await context.list({ merchantType: 'cafe' }))).toEqual(['Sándwich vegano']);
    expect(names(await context.list({ tag: 'vegan' }))).toEqual(['Sándwich vegano']);
    expect(names(await context.list({ maxPriceCents: '700000' }))).toEqual(['Sándwich vegano']);
    expect(names(await context.list({ openNow: 'true' }))).toEqual(['Sándwich vegano']);
  });

  it('pagina con cursor estable por precio asc/desc sin duplicados ni huecos y rechaza cursor inválido', async () => {
    const context = setup();
    const merchant = await createMerchant(db, {
      slug: 'carta-amplia',
      name: 'Carta Amplia',
      typeSlug: 'restaurant',
    });
    await addItem(merchant.id, { name: 'Entrada', priceCents: 500000 });
    await addItem(merchant.id, { name: 'Plato A', priceCents: 1000000 });
    await addItem(merchant.id, { name: 'Plato B', priceCents: 1000000 });
    await addItem(merchant.id, { name: 'Especial', priceCents: 2000000 });

    const first = await context.list({ sort: 'price_asc', limit: '2' });
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).not.toBeNull();
    const second = await context.list({
      sort: 'price_asc',
      limit: '2',
      cursor: first.nextCursor!,
    });
    expect(second.items).toHaveLength(2);
    expect(second.nextCursor).toBeNull();

    const allIds = [...first.items, ...second.items].map((item) => item.id);
    expect(new Set(allIds).size).toBe(4);
    expect([...first.items, ...second.items].map((item) => item.priceCents)).toEqual([
      500000, 1000000, 1000000, 2000000,
    ]);

    const descFirst = await context.list({ sort: 'price_desc', limit: '1' });
    expect(names(descFirst)).toEqual(['Especial']);

    await context.http
      .get(root)
      .query({ sort: 'price_asc', cursor: 'cursor-invalido' })
      .expect(400)
      .expect('Content-Type', problem);
  });

  it('envía caché pública para anónimos, no-store con sesión y rechaza query params inválidos', async () => {
    const context = setup();

    const anon = await context.http.get(root).expect(200);
    expect(anon.headers['cache-control']).toBe('public, max-age=30');
    expect(anon.headers['vary']).toBe('Authorization, Cookie');

    const withAuth = await context.http
      .get(root)
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(withAuth.headers['cache-control']).toBe('no-store');

    await context.http.get(root).query({ extra: '1' }).expect(400).expect('Content-Type', problem);
    await context.http
      .get(root)
      .query({ maxPriceCents: '9999999999' })
      .expect(400)
      .expect('Content-Type', problem);
  });
});
