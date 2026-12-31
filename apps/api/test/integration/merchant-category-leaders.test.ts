import { merchantCategoryLeadersResponseSchema } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantTypes,
  openingHours,
  redemptions,
  reviews,
  rewards,
} from '../../src/db/schema/index.ts';
import type { MerchantImagesService } from '../../src/modules/merchants/merchants-images.service.ts';
import { createMerchantCategoryLeadersRepository } from '../../src/modules/merchants/merchants-category-leaders.repository.ts';
import { createMerchantCategoryLeadersRouter } from '../../src/modules/merchants/merchants-category-leaders.routes.ts';
import { createMerchantCategoryLeadersService } from '../../src/modules/merchants/merchants-category-leaders.service.ts';
import { createMerchantRouter } from '../../src/modules/merchants/merchants.routes.ts';
import type { MerchantService } from '../../src/modules/merchants/merchants.service.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const endpoint = '/api/v1/merchants/category-leaders';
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
  const service = createMerchantCategoryLeadersService({
    repository: createMerchantCategoryLeadersRepository(db),
    storage: { publicUrl: (path: string) => `https://storage.example.test/${path}` },
    now: () => clock.now(),
  });
  // Montamos también `createMerchantRouter` para comprobar que `/category-leaders` gana sobre `/:slug`.
  const stubMerchants = {
    getPublicProfile: () => {
      throw new Error('No debe invocarse /:slug para /category-leaders');
    },
    findMembership: () => Promise.resolve(null),
  } as unknown as MerchantService;
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchantCategoryLeaders: createMerchantCategoryLeadersRouter(service),
      merchants: createMerchantRouter(
        stubMerchants,
        (_req, _res, next) => next(),
        {} as MerchantImagesService,
      ),
    }),
  );
  return { clock, http };
}

async function openThursdayLate(merchantId: string) {
  await db.insert(openingHours).values({
    merchantId,
    dayOfWeek: 4,
    opensAt: '20:00',
    closesAt: '01:00',
  });
}

async function seedReview(
  merchantId: string,
  overall: number,
  options: {
    clock: TestClock;
    businessDate: string;
    status?: 'published' | 'hidden';
    deletedAt?: Date | null;
  },
) {
  const customer = await createUser(db);
  const staff = await createUser(db);
  const visit = await createVisit(db, {
    customerId: customer.id,
    merchantId,
    staffId: staff.id,
    businessDate: options.businessDate,
    clock: options.clock,
  });
  const status = options.status ?? 'published';
  await db.insert(reviews).values({
    visitId: visit.id,
    customerId: customer.id,
    merchantId,
    overall,
    body: 'Excelente atención, comida recién hecha y porciones abundantes. Volvería sin dudarlo con amigos.',
    status,
    hiddenAt: status === 'hidden' ? options.clock.now() : null,
    hiddenBy: status === 'hidden' ? staff.id : null,
    deletedAt: options.deletedAt ?? null,
    createdAt: options.clock.now(),
  });
}

async function seedRedeemedStamp(
  merchantId: string,
  code: string,
  clock: TestClock,
  businessDate: string,
) {
  const customer = await createUser(db);
  const staff = await createUser(db);
  const item = await createMenuItem(db, merchantId, { name: `Premio ${code}` });
  const [reward] = await db
    .insert(rewards)
    .values({ merchantId, menuItemId: item.id, name: `Recompensa ${code}`, stampCost: 1 })
    .returning();
  if (!reward) throw new Error('No se pudo crear la recompensa de prueba');
  const [redemption] = await db
    .insert(redemptions)
    .values({
      customerId: customer.id,
      merchantId,
      rewardId: reward.id,
      stampCost: 1,
      code,
      status: 'delivered',
      deliveredBy: staff.id,
      deliveredAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 15 * 60_000),
    })
    .returning();
  if (!redemption) throw new Error('No se pudo crear el canje de prueba');
  const visit = await createVisit(db, {
    customerId: customer.id,
    merchantId,
    staffId: staff.id,
    businessDate,
    clock,
  });
  const stamp = await createStamp(db, visit, clock);
  await db.execute(sql`UPDATE stamps SET redemption_id = ${redemption.id} WHERE id = ${stamp.id}`);
}

describe('líderes abiertos por categoría y podio de sellos', () => {
  it('monta antes de /:slug, aplica caché pública, rechaza query params arbitrarios y no expone conteos internos', async () => {
    const context = setup();
    const cafe = await createMerchant(db, {
      slug: 'cafe-abierto',
      name: 'Café Abierto',
      typeSlug: 'cafe',
      coverUrl: 'merchants/cafe-cover.jpg',
      scoreSum: 20,
      reviewCount: 4,
    });
    await openThursdayLate(cafe.id);

    const response = await context.http.get(endpoint).expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=60');
    expect(response.headers['vary']).toBe('Authorization, Cookie');

    const payload = merchantCategoryLeadersResponseSchema.parse(response.body);
    expect(payload.leaders).toHaveLength(1);
    expect(payload.leaders[0]?.merchant.slug).toBe('cafe-abierto');
    expect(payload.leaders[0]?.merchant.coverUrl).toBe(
      'https://storage.example.test/merchants/cafe-cover.jpg',
    );
    const serialized = JSON.stringify(response.body);
    for (const forbidden of [
      'positiveReviewCount',
      'staffCount',
      'activeStampsCount',
      'activeRedemptionsCount',
      'redeemedStampsCount',
    ]) {
      expect(serialized).not.toContain(forbidden);
    }

    const withAuth = await context.http
      .get(endpoint)
      .set('Authorization', 'Bearer token-demo')
      .expect(200);
    expect(withAuth.headers['cache-control']).toBe('no-store');

    await context.http.get(endpoint).query({ cb: '1' }).expect(400).expect('Content-Type', problem);
  });

  it('rn14 rn15 rn40 rn41 calcula activeCount/openCount y desempata líderes abiertos por reseñas positivas, empleados, sellos y antigüedad', async () => {
    const context = setup(THURSDAY_LATE_ART);

    const cafeWinner = await createMerchant(db, {
      slug: 'cafe-ganador',
      name: 'Café Ganador',
      typeSlug: 'cafe',
      scoreSum: 18,
      reviewCount: 4, // 4,5
      createdAt: new Date('2026-01-01T12:00:00.000Z'),
    });
    const cafeRunnerUp = await createMerchant(db, {
      slug: 'cafe-segundo',
      name: 'Café Segundo',
      typeSlug: 'cafe',
      scoreSum: 18,
      reviewCount: 4, // 4,5 empate exacto en score y reviewCount
      createdAt: new Date('2025-01-01T12:00:00.000Z'),
    });
    // Cerrado a las 22:30 ART
    await createMerchant(db, {
      slug: 'cafe-cerrado',
      name: 'Café Cerrado',
      typeSlug: 'cafe',
      scoreSum: 50,
      reviewCount: 10,
    });
    // Desactivado: no suma ni a activeCount ni a openCount
    const inactive = await createMerchant(db, {
      slug: 'cafe-inactivo',
      name: 'Café Inactivo',
      typeSlug: 'cafe',
      active: false,
      scoreSum: 50,
      reviewCount: 10,
    });

    await openThursdayLate(cafeWinner.id);
    await openThursdayLate(cafeRunnerUp.id);
    await openThursdayLate(inactive.id);

    // Misma cantidad de reseñas publicadas positivas (overall >= 4), pero la oculta del segundo no cuenta.
    await seedReview(cafeWinner.id, 5, { clock: context.clock, businessDate: '2026-12-01' });
    await seedReview(cafeWinner.id, 4, { clock: context.clock, businessDate: '2026-12-02' });
    await seedReview(cafeRunnerUp.id, 5, { clock: context.clock, businessDate: '2026-12-01' });
    await seedReview(cafeRunnerUp.id, 5, {
      clock: context.clock,
      businessDate: '2026-12-02',
      status: 'hidden',
    });

    // Staff también suma para desempate (owner no cuenta).
    await createMerchantMember(db, cafeRunnerUp.id, { role: 'owner' });

    const response = await context.http.get(endpoint).expect(200);
    const payload = merchantCategoryLeadersResponseSchema.parse(response.body);

    expect(payload.categories).toEqual([
      { slug: 'cafe', name: 'Cafetería', activeCount: 3, openCount: 2 },
      { slug: 'restaurant', name: 'Restaurante', activeCount: 0, openCount: 0 },
    ]);
    expect(payload.leaders).toHaveLength(1);
    expect(payload.leaders[0]?.merchant.slug).toBe('cafe-ganador');
  });

  it('rn06 rn07 rn15 rn16 arma stampsPodium solo con comercios activos con sellos canjeados no anulados', async () => {
    const context = setup(THURSDAY_LATE_ART);
    const first = await createMerchant(db, {
      slug: 'podio-uno',
      name: 'Podio Uno',
      typeSlug: 'restaurant',
      scoreSum: 25,
      reviewCount: 5,
    });
    const second = await createMerchant(db, {
      slug: 'podio-dos',
      name: 'Podio Dos',
      typeSlug: 'cafe',
      scoreSum: 16,
      reviewCount: 4,
    });
    const withoutRedeems = await createMerchant(db, {
      slug: 'sin-canjes',
      name: 'Sin Canjes',
      typeSlug: 'restaurant',
      scoreSum: 50,
      reviewCount: 10,
    });
    const inactiveWithRedeems = await createMerchant(db, {
      slug: 'inactivo-canje',
      name: 'Inactivo Canje',
      typeSlug: 'cafe',
      active: false,
      scoreSum: 50,
      reviewCount: 10,
    });

    await seedRedeemedStamp(first.id, '111111', context.clock, '2026-12-01');
    await seedRedeemedStamp(second.id, '222222', context.clock, '2026-12-01');
    await seedRedeemedStamp(inactiveWithRedeems.id, '333333', context.clock, '2026-12-01');

    // Sello vigente sin canjear no habilita el podio.
    const customer = await createUser(db);
    const staff = await createUser(db);
    const visit = await createVisit(db, {
      customerId: customer.id,
      merchantId: withoutRedeems.id,
      staffId: staff.id,
      businessDate: '2026-12-01',
      clock: context.clock,
    });
    await createStamp(db, visit, context.clock);

    const response = await context.http.get(endpoint).expect(200);
    const payload = merchantCategoryLeadersResponseSchema.parse(response.body);
    expect(payload.stampsPodium.map((item) => item.slug)).toEqual(['podio-uno', 'podio-dos']);
  });

  const winnerOf = async (context: ReturnType<typeof setup>) => {
    const response = await context.http.get(endpoint).expect(200);
    return merchantCategoryLeadersResponseSchema.parse(response.body).leaders[0]?.merchant.slug;
  };

  const openCafe = async (slug: string, overrides: Parameters<typeof createMerchant>[1] = {}) => {
    const merchant = await createMerchant(db, {
      slug,
      name: slug,
      typeSlug: 'cafe',
      scoreSum: 46,
      reviewCount: 10,
      createdAt: new Date('2025-06-01T12:00:00.000Z'),
      ...overrides,
    });
    await openThursdayLate(merchant.id);
    return merchant;
  };

  it('rn14 rn15 prioriza el promedio positivo visible, con el redondeo de 3,45', async () => {
    await openCafe('sin-resenas', { scoreSum: 0, reviewCount: 0 });
    await openCafe('bajo-umbral', { scoreSum: 344, reviewCount: 100 }); // 3,4
    const fewPositive = await openCafe('nuevo-positivo', { scoreSum: 10, reviewCount: 2 });
    const context = setup();
    expect(await winnerOf(context)).toBe(fewPositive.slug);

    await openCafe('en-umbral', { scoreSum: 345, reviewCount: 100 }); // 3,5
    expect(await winnerOf(context)).toBe('en-umbral');
  });

  it('rn15 desempata por Puntuación y por cantidad de reseñas', async () => {
    // Ids fijos: sin el criterio de cantidad de reseñas ganaría `base`.
    await openCafe('base', { id: '00000000-0000-4000-8000-00000000000a' });
    await openCafe('mas-resenas', {
      id: '00000000-0000-4000-8000-00000000000b',
      scoreSum: 92,
      reviewCount: 20,
    });
    const context = setup();
    expect(await winnerOf(context)).toBe('mas-resenas');

    await openCafe('mejor-puntuado', { scoreSum: 47, reviewCount: 10 });
    expect(await winnerOf(context)).toBe('mejor-puntuado');
  });

  it('rn06 rn07 rn15 desempata por empleados, sellos, canjes, antigüedad e id', async () => {
    const context = setup();
    const first = await openCafe('primero', { id: '00000000-0000-4000-8000-00000000000a' });
    const second = await openCafe('segundo', { id: '00000000-0000-4000-8000-00000000000b' });
    expect(await winnerOf(context)).toBe(first.slug);

    const older = await openCafe('antiguo', { createdAt: new Date('2024-01-01T00:00:00.000Z') });
    expect(await winnerOf(context)).toBe(older.slug);

    const customer = await createUser(db);
    const staff = await createUser(db);
    const item = await createMenuItem(db, second.id);
    const [reward] = await db
      .insert(rewards)
      .values({ merchantId: second.id, menuItemId: item.id, name: 'Premio', stampCost: 1 })
      .returning();
    await db.insert(redemptions).values({
      customerId: customer.id,
      merchantId: second.id,
      rewardId: reward!.id,
      stampCost: 1,
      code: '444444',
      expiresAt: new Date(context.clock.now().getTime() + 15 * 60_000),
    });
    expect(await winnerOf(context)).toBe(second.slug);

    const visit = await createVisit(db, {
      customerId: customer.id,
      merchantId: first.id,
      staffId: staff.id,
      businessDate: '2026-12-01',
      clock: context.clock,
    });
    await createStamp(db, visit, context.clock);
    expect(await winnerOf(context)).toBe(first.slug);

    await createMerchantMember(db, older.id, { role: 'staff' });
    expect(await winnerOf(context)).toBe(older.slug);
  });

  it('rn15 las reseñas positivas pesan más que los empleados', async () => {
    const context = setup();
    const staffed = await openCafe('con-empleados', { id: '00000000-0000-4000-8000-00000000000a' });
    const praised = await openCafe('con-positivas', { id: '00000000-0000-4000-8000-00000000000b' });
    await createMerchantMember(db, staffed.id, { role: 'staff' });
    await seedReview(praised.id, 5, { clock: context.clock, businessDate: '2026-12-01' });

    expect(await winnerOf(context)).toBe(praised.slug);
  });

  it('rn06 rn07 no cuenta sellos ni canjes vencidos', async () => {
    const context = setup();
    const first = await openCafe('primero', { id: '00000000-0000-4000-8000-00000000000a' });
    const second = await openCafe('segundo', { id: '00000000-0000-4000-8000-00000000000b' });
    const longAgo = new TestClock(new Date('2025-01-05T12:00:00.000Z'));
    const customer = await createUser(db);
    const staff = await createUser(db);
    const visit = await createVisit(db, {
      customerId: customer.id,
      merchantId: second.id,
      staffId: staff.id,
      businessDate: '2025-01-05',
      clock: longAgo,
    });
    await createStamp(db, visit, longAgo);
    const item = await createMenuItem(db, second.id);
    const [reward] = await db
      .insert(rewards)
      .values({ merchantId: second.id, menuItemId: item.id, name: 'Premio', stampCost: 1 })
      .returning();
    await db.insert(redemptions).values({
      customerId: customer.id,
      merchantId: second.id,
      rewardId: reward!.id,
      stampCost: 1,
      code: '555555',
      expiresAt: new Date(context.clock.now().getTime() - 60_000),
    });

    expect(await winnerOf(context)).toBe(first.slug);
  });

  it('rn06 rn15 ordena el podio por canjes y antigüedad, y lo limita a 3', async () => {
    const context = setup();
    const entries = [
      { slug: 'cuarto', scoreSum: 40, redeemed: 1, createdAt: '2025-01-01' },
      { slug: 'tercero', scoreSum: 46, redeemed: 1, createdAt: '2026-08-01' },
      { slug: 'segundo', scoreSum: 46, redeemed: 1, createdAt: '2025-02-01' },
      { slug: 'primero', scoreSum: 46, redeemed: 2, createdAt: '2026-09-01' },
    ];
    let code = 500000;
    for (const entry of entries) {
      const merchant = await openCafe(entry.slug, {
        scoreSum: entry.scoreSum,
        createdAt: new Date(`${entry.createdAt}T00:00:00.000Z`),
      });
      for (let index = 0; index < entry.redeemed; index += 1) {
        code += 1;
        await seedRedeemedStamp(merchant.id, String(code), context.clock, '2026-12-01');
      }
    }

    const response = await context.http.get(endpoint).expect(200);
    const payload = merchantCategoryLeadersResponseSchema.parse(response.body);
    expect(payload.stampsPodium.map((item) => item.slug)).toEqual([
      'primero',
      'segundo',
      'tercero',
    ]);
  });
});
