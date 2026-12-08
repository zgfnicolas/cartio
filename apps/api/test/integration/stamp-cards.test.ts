import { stampCardsResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { redemptions, rewards, stamps, visits, type users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createStampCardsRepository } from '../../src/modules/redemptions/redemptions-cards.repository.ts';
import { createStampCardsRouter } from '../../src/modules/redemptions/redemptions-cards.routes.ts';
import { createStampCardsService } from '../../src/modules/redemptions/redemptions-cards.service.ts';
import {
  createMenuItem,
  createMerchant,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const now = new Date('2026-01-10T15:00:00Z');
const clock = new TestClock(new Date('2026-01-01T15:00:00Z'));
const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now: () => now });
const auth = createAuthRepository(db, () => now);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});
const service = createStampCardsService(createStampCardsRepository(db), () => now);
const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createStampCardsRouter(service, authenticate),
  }),
);
const path = '/api/v1/me/stamp-cards';
const problem = /application\/problem\+json/;
const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

it('rn06, rn24 y rn25 cuenta solo sellos vigentes propios y conserva los cartones desactivados y vacíos', async () => {
  const customer = await createUser(db);
  const otherCustomer = await createUser(db);
  const staff = await createUser(db);
  const merchant = await createMerchant(db, { name: 'Café A', active: false });
  const zeroBalanceMerchant = await createMerchant(db, { name: 'Café B' });
  const item = await createMenuItem(db, merchant.id);
  const [coffee, tea] = await db
    .insert(rewards)
    .values([
      { merchantId: merchant.id, menuItemId: item.id, stampCost: 1, name: 'Café de regalo' },
      { merchantId: merchant.id, menuItemId: item.id, stampCost: 4, name: 'Té de regalo' },
    ])
    .returning();
  if (!coffee || !tea) throw new Error('No se crearon las recompensas de prueba');
  await db.insert(rewards).values({
    merchantId: merchant.id,
    menuItemId: item.id,
    stampCost: 3,
    name: 'Café anterior',
    active: false,
  });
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
      deliveredAt: now,
    })
    .returning();
  if (!used) throw new Error('No se creó el canje de prueba');

  async function record(
    day: number,
    values: Partial<Pick<typeof stamps.$inferInsert, 'expiresAt' | 'voidedAt' | 'redemptionId'>>,
    merchantId = merchant.id,
    customerId = customer.id,
  ) {
    const visit = await createVisit(db, {
      customerId,
      merchantId,
      staffId: staff.id,
      businessDate: `2026-01-0${day}`,
      clock,
    });
    const stamp = await createStamp(db, visit, clock);
    if (values.voidedAt) {
      await db
        .update(visits)
        .set({ voided: true, voidedAt: values.voidedAt, voidedBy: staff.id })
        .where(eq(visits.id, visit.id));
    }
    await db.update(stamps).set(values).where(eq(stamps.id, stamp.id));
  }

  const earliest = new Date('2026-01-11T15:00:00Z');
  await record(1, { expiresAt: earliest });
  await record(2, { expiresAt: new Date('2026-01-12T15:00:00Z') });
  await record(3, { expiresAt: now });
  await record(4, { expiresAt: new Date('2026-01-09T15:00:00Z') });
  await record(5, { voidedAt: now });
  await record(6, { redemptionId: used.id });
  await record(7, { expiresAt: new Date('2026-01-10T16:00:00Z') }, merchant.id, otherCustomer.id);
  await record(8, { expiresAt: now }, zeroBalanceMerchant.id);

  const response = await http
    .get(path)
    .auth(await tokenFor(customer), { type: 'bearer' })
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(stampCardsResponseSchema.parse(response.body)).toEqual({
    items: [
      {
        merchant: { id: merchant.id, name: merchant.name, active: false },
        balance: 2,
        nextExpirationAt: earliest.toISOString(),
        rewards: [
          { id: coffee.id, name: coffee.name, stampCost: 1, stampsNeeded: 0 },
          { id: tea.id, name: tea.name, stampCost: 4, stampsNeeded: 2 },
        ],
      },
      {
        merchant: { id: zeroBalanceMerchant.id, name: zeroBalanceMerchant.name, active: true },
        balance: 0,
        nextExpirationAt: null,
        rewards: [],
      },
    ],
  });
});

it('rn27 exige sesión de cliente y rechaza que se indique otro cliente por parámetro', async () => {
  const customer = await createUser(db);
  const admin = await createUser(db, { role: 'admin' });
  await http.get(path).expect(401).expect('Content-Type', problem);
  await http
    .get(path)
    .auth(await tokenFor(admin), { type: 'bearer' })
    .expect(403)
    .expect('Content-Type', problem);
  const token = await tokenFor(customer);
  await http
    .get(path)
    .auth(token, { type: 'bearer' })
    .query({ customerId: admin.id })
    .expect(400)
    .expect('Content-Type', problem);
  await http.get(path).auth(token, { type: 'bearer' }).expect(200, { items: [] });
});
