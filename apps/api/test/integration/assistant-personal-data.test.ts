import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, expect, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import {
  favorites,
  merchantTypes,
  redemptions,
  rewards,
  stamps,
  visits,
} from '../../src/db/schema/index.ts';
import { createMerchantFavoritesRepository } from '../../src/modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesService } from '../../src/modules/merchants/merchants-favorites.service.ts';
import { createRedemptionsAssistantRepository } from '../../src/modules/redemptions/redemptions-assistant.repository.ts';
import { createRedemptionsAssistantService } from '../../src/modules/redemptions/redemptions-assistant.service.ts';
import {
  createMenuItem,
  createMerchant,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const NOW = new Date('2026-12-23T15:00:00.000Z');
const DAY = 24 * 60 * 60_000;
const clock = new TestClock(new Date('2026-12-01T15:00:00.000Z'));

const stampsService = createRedemptionsAssistantService({
  repository: createRedemptionsAssistantRepository(db),
  now: () => NOW,
});
const favoritesService = createMerchantFavoritesService({
  repository: createMerchantFavoritesRepository(db),
  storage: { publicUrl: (path: string) => path },
  now: () => NOW,
});

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});

const createCafe = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });
afterAll(async () => db.$client.end());

async function world() {
  const customer = await createUser(db);
  const other = await createUser(db);
  const staff = await createUser(db);
  const merchant = await createCafe({ name: 'Café Sur' });
  const item = await createMenuItem(db, merchant.id);
  const [coffee, cake] = await db
    .insert(rewards)
    .values([
      { merchantId: merchant.id, menuItemId: item.id, stampCost: 5, name: 'Café gratis' },
      { merchantId: merchant.id, menuItemId: item.id, stampCost: 8, name: 'Torta gratis' },
    ])
    .returning();
  if (!coffee || !cake) throw new Error('No se crearon las recompensas de prueba');
  let day = 0;
  async function stamp(
    values: Partial<Pick<typeof stamps.$inferInsert, 'expiresAt' | 'voidedAt' | 'redemptionId'>>,
    owner = customer.id,
    merchantId = merchant.id,
  ) {
    day += 1;
    const visit = await createVisit(db, {
      customerId: owner,
      merchantId,
      staffId: staff.id,
      businessDate: new Date(Date.UTC(2026, 0, day)).toISOString().slice(0, 10),
      clock,
    });
    const created = await createStamp(db, visit, clock);
    if (values.voidedAt) {
      await db
        .update(visits)
        .set({ voided: true, voidedAt: values.voidedAt, voidedBy: staff.id })
        .where(eq(visits.id, visit.id));
    }
    await db.update(stamps).set(values).where(eq(stamps.id, created.id));
  }
  return { customer, other, staff, merchant, item, coffee, cake, stamp };
}

const in30Days = new Date(NOW.getTime() + 30 * DAY);

it('rn06 y rn25 cuenta solo sellos vigentes: no vencidos, no canjeados y no anulados', async () => {
  const { customer, staff, merchant, coffee, stamp } = await world();
  const [used] = await db
    .insert(redemptions)
    .values({
      merchantId: merchant.id,
      customerId: customer.id,
      rewardId: coffee.id,
      stampCost: 1,
      code: '003456',
      status: 'delivered',
      deliveredBy: staff.id,
      deliveredAt: NOW,
    })
    .returning();
  if (!used) throw new Error('No se creó el canje de prueba');

  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) });
  await stamp({ expiresAt: new Date(NOW.getTime() + 90 * DAY) });
  await stamp({ expiresAt: NOW }); // vence en este mismo instante: ya no vale (RN-06)
  await stamp({ expiresAt: new Date(NOW.getTime() - DAY) });
  await stamp({ voidedAt: NOW }); // visita anulada (RN-25)
  await stamp({ redemptionId: used.id }); // ya canjeado (RN-09)

  const { cards } = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    limit: 10,
  });

  expect(cards).toHaveLength(1);
  expect(cards[0]).toMatchObject({
    merchantId: merchant.id,
    merchantName: 'Café Sur',
    balance: 2,
    expiringSoon: 0,
    nextExpirationAt: new Date(NOW.getTime() + 60 * DAY).toISOString(),
    rewards: [
      { name: 'Café gratis', stampCost: 5, stampsNeeded: 3 },
      { name: 'Torta gratis', stampCost: 8, stampsNeeded: 6 },
    ],
  });
});

it('rn06 cuenta como por vencer lo que vence hasta 30 días desde ahora, incluido el borde exacto', async () => {
  const { customer, stamp } = await world();
  await stamp({ expiresAt: new Date(NOW.getTime() + DAY) });
  await stamp({ expiresAt: in30Days }); // justo en el borde: cuenta
  await stamp({ expiresAt: new Date(in30Days.getTime() + 1) }); // un instante después: no cuenta
  await stamp({ expiresAt: new Date(NOW.getTime() + 120 * DAY) });

  const { cards } = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    limit: 10,
  });
  expect(cards[0]).toMatchObject({ balance: 4, expiringSoon: 2 });

  const narrower = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    withinDays: 7,
    limit: 10,
  });
  expect(narrower.cards[0]).toMatchObject({ balance: 4, expiringSoon: 1 });
});

it('rn24 no muestra un comercio desactivado aunque tenga sellos vigentes', async () => {
  const { customer, merchant, stamp } = await world();
  const inactive = await createCafe({ name: 'Café Cerrado', active: false });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) }, customer.id, inactive.id);

  const { cards } = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    limit: 10,
  });

  expect(cards.map((card) => card.merchantId)).toEqual([merchant.id]);
  expect(await stampsService.listStampMerchantIds(customer.id)).toEqual([merchant.id]);
});

it('rn06 los ids de comercios con sellos vigentes no tienen tope y excluyen vencidos, canjeados y anulados', async () => {
  const { customer, other, stamp } = await world();
  const ids: string[] = [];
  for (let index = 0; index < 51; index += 1) {
    const cafe = await createCafe({ name: `Café ${index}` });
    ids.push(cafe.id);
    await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) }, customer.id, cafe.id);
  }
  const expired = await createCafe({ name: 'Café Vencido' });
  await stamp({ expiresAt: new Date(NOW.getTime() - DAY) }, customer.id, expired.id);
  const voided = await createCafe({ name: 'Café Anulado' });
  await stamp({ voidedAt: NOW }, customer.id, voided.id);
  const foreign = await createCafe({ name: 'Café Ajeno' });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) }, other.id, foreign.id);

  const found = await stampsService.listStampMerchantIds(customer.id);

  expect(found.toSorted()).toEqual(ids.toSorted());
});

it('rn06 no muestra un cartón sin sellos vigentes', async () => {
  const { customer, merchant, stamp } = await world();
  const empty = await createCafe({ name: 'Café Vacío' });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) });
  await stamp({ expiresAt: new Date(NOW.getTime() - DAY) }, customer.id, empty.id);

  const { cards } = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    limit: 10,
  });

  expect(cards.map((card) => card.merchantId)).toEqual([merchant.id]);
});

it('rn24 las recompensas inactivas quedan afuera del cartón', async () => {
  const { customer, stamp } = await world();
  await db.update(rewards).set({ active: false }).where(eq(rewards.stampCost, 8));
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) });

  const { cards } = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    limit: 10,
  });

  expect(cards[0]?.rewards.map((reward) => reward.name)).toEqual(['Café gratis']);
});

it('rn27 nunca mezcla los sellos de dos clientes ni filtra por comercio de otro', async () => {
  const { customer, other, merchant, stamp } = await world();
  const second = await createCafe({ name: 'Otro Café' });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) });
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) }, other.id);
  await stamp({ expiresAt: new Date(NOW.getTime() + 60 * DAY) }, other.id, second.id);

  const mine = await stampsService.listCustomerStampCards({ customerId: customer.id, limit: 10 });
  const theirs = await stampsService.listCustomerStampCards({ customerId: other.id, limit: 10 });
  const onlySecond = await stampsService.listCustomerStampCards({
    customerId: customer.id,
    merchantId: second.id,
    limit: 10,
  });

  expect(mine.cards.map((card) => [card.merchantId, card.balance])).toEqual([[merchant.id, 1]]);
  expect(theirs.cards.map((card) => card.balance).toSorted()).toEqual([1, 1]);
  // Pedir el comercio donde solo tiene sellos otra persona no devuelve nada.
  expect(onlySecond.cards).toEqual([]);
  expect(JSON.stringify(mine)).not.toContain(other.id);
});

it('rn24 los favoritos del cliente son solo ids de comercios activos, los más recientes primero', async () => {
  const customer = await createUser(db);
  const other = await createUser(db);
  const first = await createCafe({ name: 'Café A' });
  const second = await createCafe({ name: 'Café B' });
  const inactive = await createCafe({ name: 'Café C', active: false });
  const onlyOther = await createCafe({ name: 'Café D' });
  await db.insert(favorites).values([
    { customerId: customer.id, merchantId: first.id, createdAt: new Date('2026-12-01T12:00:00Z') },
    { customerId: customer.id, merchantId: second.id, createdAt: new Date('2026-12-10T12:00:00Z') },
    {
      customerId: customer.id,
      merchantId: inactive.id,
      createdAt: new Date('2026-12-15T12:00:00Z'),
    },
    { customerId: other.id, merchantId: onlyOther.id, createdAt: new Date('2026-12-20T12:00:00Z') },
  ]);

  expect(await favoritesService.listActiveMerchantIds(customer.id)).toEqual([second.id, first.id]);
  expect(await favoritesService.listActiveMerchantIds(other.id)).toEqual([onlyOther.id]);
});

it('rn24 sin favoritos ni sellos las listas vienen vacías', async () => {
  const customer = await createUser(db);

  expect(await favoritesService.listActiveMerchantIds(customer.id)).toEqual([]);
  expect(await stampsService.listCustomerStampCards({ customerId: customer.id, limit: 5 })).toEqual(
    { cards: [] },
  );
  expect(await stampsService.listStampMerchantIds(customer.id)).toEqual([]);
});
