import { randomUUID } from 'node:crypto';
import {
  customerVisitHistoryResponseSchema,
  merchantVisitHistoryResponseSchema,
  problemDetailsSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchants,
  redemptions,
  reviews,
  rewards,
  stamps,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createVisitHistoryRepository } from '../../src/modules/stamps/stamps-history.repository.ts';
import {
  createCustomerVisitHistoryRouter,
  createMerchantVisitHistoryRouter,
} from '../../src/modules/stamps/stamps-history.routes.ts';
import { createVisitHistoryService } from '../../src/modules/stamps/stamps-history.service.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET });
const auth = createAuthRepository(db);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});
const merchantRepository = createMerchantRepository(db);
const history = createVisitHistoryService(createVisitHistoryRepository(db));
const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createCustomerVisitHistoryRouter(history, authenticate),
    merchants: createMerchantVisitHistoryRouter(history, authenticate, (id, merchantId) =>
      merchantRepository.findMembership(id, merchantId),
    ),
  }),
);

const reviewBody =
  'Excelente atención y muy rica la comida, volvería sin dudarlo el próximo fin de semana.';
const customerPath = '/api/v1/me/visits';
const merchantPath = (id: string) => `/api/v1/merchants/${id}/visits`;
const problem = /application\/problem\+json/;
const businessDate = '2026-01-03';

const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

async function setup() {
  const owner = await createUser(db);
  const staff = await createUser(db);
  const customer = await createUser(db);
  const merchant = await createMerchant(db, { name: 'Café del barrio' });
  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
  return { owner, staff, customer, merchant };
}

async function recordVisit(
  merchantId: string,
  customerId: string,
  staffId: string,
  at: string,
  voidedBy?: string,
) {
  const visit = await createVisit(db, { merchantId, customerId, staffId, businessDate });
  await db
    .update(visits)
    .set({
      createdAt: sql`${at}::timestamptz`,
      ...(voidedBy && {
        voided: true,
        voidedBy,
        voidedAt: new Date('2026-01-04T01:30:00Z'),
        voidReason: 'Motivo privado de la anulación',
      }),
    })
    .where(eq(visits.id, visit.id));
  return visit;
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

describe('historial de visitas', () => {
  it('rn25 y rn40 lista el historial propio, marca las anuladas y conserva el día de negocio', async () => {
    const { owner, staff, customer, merchant } = await setup();
    const otherCustomer = await createUser(db);
    const secondMerchant = await createMerchant(db, { name: 'Café de la esquina' });
    await createMerchantMember(db, secondMerchant.id, { userId: staff.id, role: 'staff' });
    const voided = await recordVisit(
      merchant.id,
      customer.id,
      staff.id,
      '2026-01-04T01:10:00Z',
      owner.id,
    );
    const registered = await recordVisit(
      secondMerchant.id,
      customer.id,
      staff.id,
      '2026-01-04T00:10:00Z',
    );
    await recordVisit(merchant.id, otherCustomer.id, staff.id, '2026-01-04T01:20:00Z');
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));

    const token = await tokenFor(customer);
    const first = await http
      .get(customerPath)
      .auth(token, { type: 'bearer' })
      .query({ limit: 1 })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const page = customerVisitHistoryResponseSchema.parse(first.body);
    expect(page.items).toEqual([
      {
        visitId: voided.id,
        createdAt: '2026-01-04T01:10:00.000Z',
        businessDate,
        voided: true,
        merchant: { id: merchant.id, name: merchant.name },
      },
    ]);
    expect(page.nextCursor).toBeTruthy();
    const second = await http
      .get(customerPath)
      .auth(token, { type: 'bearer' })
      .query({ limit: 1, cursor: page.nextCursor })
      .expect(200);
    expect(customerVisitHistoryResponseSchema.parse(second.body)).toEqual({
      items: [
        {
          visitId: registered.id,
          createdAt: '2026-01-04T00:10:00.000Z',
          businessDate,
          voided: false,
          merchant: { id: secondMerchant.id, name: secondMerchant.name },
        },
      ],
      nextCursor: null,
    });
  });

  it('el dueño solo ve su comercio y pagina sin saltos entre fechas iguales o separadas por microsegundos', async () => {
    const { owner, staff, customer, merchant } = await setup();
    const secondCustomer = await createUser(db);
    const thirdCustomer = await createUser(db);
    const otherMerchant = await createMerchant(db);
    const first = await recordVisit(
      merchant.id,
      customer.id,
      staff.id,
      '2026-01-04T01:00:00.123456Z',
      owner.id,
    );
    const second = await recordVisit(
      merchant.id,
      secondCustomer.id,
      staff.id,
      '2026-01-04T01:00:00.123456Z',
    );
    const third = await recordVisit(
      merchant.id,
      thirdCustomer.id,
      staff.id,
      '2026-01-04T01:00:00.123455Z',
    );
    await recordVisit(otherMerchant.id, customer.id, staff.id, '2026-01-04T01:00:00.123457Z');

    const token = await tokenFor(owner);
    const expectedIds = [[first.id, second.id].sort().reverse(), [third.id]].flat();
    let cursor: string | null = null;
    for (const [index, visitId] of expectedIds.entries()) {
      const response = await http
        .get(merchantPath(merchant.id))
        .auth(token, { type: 'bearer' })
        .query(cursor ? { cursor, limit: 1 } : { limit: 1 })
        .expect(200)
        .expect('Cache-Control', 'no-store');
      const page = merchantVisitHistoryResponseSchema.parse(response.body);
      expect(page.items).toEqual([
        {
          visitId,
          createdAt: '2026-01-04T01:00:00.123Z',
          businessDate,
          voided: visitId === first.id,
          customerName: 'Cliente P.',
          method: 'customer_scans',
          staffName: 'Cliente P.',
          hasReview: false,
          stampRedeemed: false,
          voidReason: visitId === first.id ? 'Motivo privado de la anulación' : null,
        },
      ]);
      cursor = page.nextCursor;
      if (index === expectedIds.length - 1) expect(cursor).toBeNull();
      else expect(cursor).toBeTruthy();
    }
  });

  it('rn24 y rn27 exige sesión y limita el historial comercial al dueño del comercio activo', async () => {
    const { owner, staff, merchant } = await setup();
    const admin = await createUser(db, { role: 'admin' });
    const outsider = await createUser(db);
    const anotherMerchant = await createMerchant(db);
    await createMerchantMember(db, anotherMerchant.id, { userId: outsider.id, role: 'owner' });
    const path = merchantPath(merchant.id);
    await http.get(customerPath).expect(401).expect('Content-Type', problem);
    await http.get(path).expect(401).expect('Content-Type', problem);
    const adminToken = await tokenFor(admin);
    const ownerToken = await tokenFor(owner);
    await http
      .get(customerPath)
      .auth(adminToken, { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .get(path)
      .auth(adminToken, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .get(path)
      .auth(await tokenFor(staff), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    const foreign = await http
      .get(path)
      .auth(await tokenFor(outsider), { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
    const absent = await http
      .get(merchantPath(randomUUID()))
      .auth(ownerToken, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
    const { code, title } = problemDetailsSchema.parse(absent.body);
    expect(foreign.body).toMatchObject({ code, title });
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    await http
      .get(path)
      .auth(ownerToken, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
  });

  it('rn25 y rn16 informa reseña y sello canjeado y filtra las últimas 24 h', async () => {
    const { owner, staff, merchant } = await setup();
    const sofia = await createUser(db, { name: 'Sofía Ramírez' });
    const older = await createUser(db);
    const now = Date.now();
    const recent = await recordVisit(
      merchant.id,
      sofia.id,
      staff.id,
      new Date(now - 60 * 60_000).toISOString(),
    );
    await recordVisit(
      merchant.id,
      older.id,
      staff.id,
      new Date(now - 25 * 60 * 60_000).toISOString(),
    );
    await db.insert(reviews).values({
      visitId: recent.id,
      merchantId: merchant.id,
      customerId: sofia.id,
      overall: 5,
      body: reviewBody,
    });

    const token = await tokenFor(owner);
    const response = await http
      .get(merchantPath(merchant.id))
      .auth(token, { type: 'bearer' })
      .query({ window: '24h' })
      .expect(200);
    expect(merchantVisitHistoryResponseSchema.parse(response.body).items).toEqual([
      expect.objectContaining({
        visitId: recent.id,
        customerName: 'Sofía R.',
        hasReview: true,
        stampRedeemed: false,
      }),
    ]);
    await http
      .get(merchantPath(merchant.id))
      .auth(token, { type: 'bearer' })
      .query({ window: '7d' })
      .expect(400);
    await http
      .get(customerPath)
      .auth(await tokenFor(sofia), { type: 'bearer' })
      .query({ window: '24h' })
      .expect(400);
  });

  it('rn25 informa el sello canjeado y rn16 ignora las reseñas ocultas o borradas', async () => {
    const { owner, staff, merchant } = await setup();
    const redeemed = await createUser(db);
    const hidden = await createUser(db);
    const at = new Date(Date.now() - 60 * 60_000);
    const redeemedVisit = await recordVisit(merchant.id, redeemed.id, staff.id, at.toISOString());
    const hiddenVisit = await recordVisit(
      merchant.id,
      hidden.id,
      staff.id,
      new Date(at.getTime() - 60_000).toISOString(),
    );

    const item = await createMenuItem(db, merchant.id);
    const [reward] = await db
      .insert(rewards)
      .values({ merchantId: merchant.id, menuItemId: item.id, name: 'Café gratis', stampCost: 1 })
      .returning();
    const [redemption] = await db
      .insert(redemptions)
      .values({
        merchantId: merchant.id,
        customerId: redeemed.id,
        rewardId: reward!.id,
        stampCost: 1,
        code: '123456',
        status: 'delivered',
        deliveredBy: staff.id,
        deliveredAt: at,
      })
      .returning();
    const stamp = await createStamp(db, redeemedVisit);
    await db.update(stamps).set({ redemptionId: redemption!.id }).where(eq(stamps.id, stamp.id));

    const review = { merchantId: merchant.id, overall: 5, body: reviewBody };
    await db
      .insert(reviews)
      .values({ ...review, visitId: redeemedVisit.id, customerId: redeemed.id, deletedAt: at });
    await db.insert(reviews).values({
      ...review,
      visitId: hiddenVisit.id,
      customerId: hidden.id,
      status: 'hidden',
      hiddenAt: at,
      hiddenBy: owner.id,
    });

    const response = await http
      .get(merchantPath(merchant.id))
      .auth(await tokenFor(owner), { type: 'bearer' })
      .expect(200);
    expect(merchantVisitHistoryResponseSchema.parse(response.body).items).toEqual([
      expect.objectContaining({
        visitId: redeemedVisit.id,
        stampRedeemed: true,
        hasReview: false,
      }),
      expect.objectContaining({ visitId: hiddenVisit.id, stampRedeemed: false, hasReview: false }),
    ]);
  });

  it('devuelve listas vacías y rechaza límites, identificadores y cursores inválidos', async () => {
    const { owner, customer, merchant } = await setup();
    const customerToken = await tokenFor(customer);
    const ownerToken = await tokenFor(owner);
    const path = merchantPath(merchant.id);
    await http
      .get(customerPath)
      .auth(customerToken, { type: 'bearer' })
      .expect(200, { items: [], nextCursor: null });
    await http
      .get(path)
      .auth(ownerToken, { type: 'bearer' })
      .expect(200, { items: [], nextCursor: null });
    await http
      .get(customerPath)
      .auth(customerToken, { type: 'bearer' })
      .query({ customerId: owner.id })
      .expect(400)
      .expect('Content-Type', problem);
    await http.get(merchantPath('malformado')).auth(ownerToken, { type: 'bearer' }).expect(400);
    await http.get(path).auth(ownerToken, { type: 'bearer' }).query({ limit: 51 }).expect(400);
    const invalid = await http
      .get(path)
      .auth(ownerToken, { type: 'bearer' })
      .query({ cursor: Buffer.from(JSON.stringify({ id: randomUUID() })).toString('base64url') })
      .expect(400)
      .expect('Content-Type', problem);
    expect(invalid.body).toMatchObject({ code: 'invalid_cursor' });
  });

  it('rechaza el año cero de un cursor antes de que PostgreSQL lo interprete', async () => {
    const { customer, merchant, owner } = await setup();
    const cursor = Buffer.from(
      JSON.stringify({ id: randomUUID(), createdAt: '0000-01-01T00:00:00.000000Z' }),
    ).toString('base64url');
    const targets = [
      { path: customerPath, user: customer },
      { path: merchantPath(merchant.id), user: owner },
    ];
    for (const { path, user } of targets) {
      const response = await http
        .get(path)
        .auth(await tokenFor(user), { type: 'bearer' })
        .query({ cursor })
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body).toMatchObject({ code: 'invalid_cursor' });
    }
  });
});
