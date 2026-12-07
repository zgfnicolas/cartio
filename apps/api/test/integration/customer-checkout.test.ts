import { randomBytes } from 'node:crypto';
import { checkoutVisitResponseSchema, customerQrResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  idempotencyKeys,
  merchantMembers,
  merchants,
  qrTokens,
  stampPrograms,
  stamps,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createCheckoutRepository } from '../../src/modules/stamps/stamps-checkout.repository.ts';
import {
  createCheckoutRouter,
  createCustomerQrRouter,
} from '../../src/modules/stamps/stamps-checkout.routes.ts';
import { createCheckoutService } from '../../src/modules/stamps/stamps-checkout.service.ts';
import { createCustomerQrTokens } from '../../src/modules/stamps/stamps-qr-token.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const qrSecret = randomBytes(32).toString('hex');
const meQr = '/api/v1/me/qr';
const problem = /application\/problem\+json/;
const route = (merchantId: string) => `/api/v1/merchants/${merchantId}/visits`;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

async function setup(options: { failStamp?: () => boolean; qrConfigured?: boolean } = {}) {
  const clock = new TestClock(new Date('2026-01-02T02:59:45.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const auth = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
  });
  const repository = createCheckoutRepository(db);
  const logger = { info: vi.fn() };
  const service = createCheckoutService({
    repository: {
      transaction: (operation) =>
        repository.transaction((tx) =>
          operation({
            ...tx,
            async addStamp(data) {
              const stamp = await tx.addStamp(data);
              if (options.failStamp?.()) throw new Error('Falla simulada al guardar el sello');
              return stamp;
            },
          }),
        ),
    },
    tokens: options.qrConfigured === false ? undefined : createCustomerQrTokens(qrSecret),
    timeZone: 'America/Argentina/Buenos_Aires',
    logger,
    now,
  });
  const memberships = createMerchantRepository(db);
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      profile: createCustomerQrRouter(service, authenticate),
      merchants: createCheckoutRouter(service, authenticate, (userId, merchantId) =>
        memberships.findMembership(userId, merchantId),
      ),
    }),
  );
  const tokenFor = (user: typeof users.$inferSelect) =>
    tokens.sign({
      userId: user.id,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
    });
  const merchant = await createMerchant(db);
  const staff = await createUser(db, { emailVerifiedAt: now() });
  const customer = await createUser(db, { name: 'Ana María Solicitud', emailVerifiedAt: now() });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
  const staffToken = await tokenFor(staff);
  const customerToken = await tokenFor(customer);

  return {
    clock,
    logger,
    http,
    merchant,
    customer,
    customerToken,
    staff,
    staffToken,
    tokenFor,
    async issue(this: void, access = customerToken) {
      const result = await http.post(meQr).auth(access, { type: 'bearer' }).expect(201);
      return customerQrResponseSchema.parse(result.body);
    },
    preview: (token: string, access = staffToken, merchantId = merchant.id) =>
      http
        .post(`${route(merchantId)}/preview`)
        .auth(access, { type: 'bearer' })
        .send({ token }),
    confirm(
      this: void,
      token: string,
      key?: string,
      access = staffToken,
      merchantId = merchant.id,
    ) {
      const call = http.post(route(merchantId)).auth(access, { type: 'bearer' }).send({ token });
      return key ? call.set('Idempotency-Key', key) : call;
    },
  };
}

describe('QR del cliente y confirmación en caja', () => {
  it('rn01, rn03 y rn06 muestran solo el nombre de pila y guardan una visita con el plazo vigente', async () => {
    const { issue, clock, preview, confirm, merchant, customer, staff, logger } = await setup();
    await db.insert(stampPrograms).values({ merchantId: merchant.id, expirationDays: 30 });
    const qr = await issue();
    expect(Date.parse(qr.expiresAt) - clock.now().getTime()).toBe(60_000);
    await preview(qr.token).expect(200, { firstName: 'Ana' }).expect('Cache-Control', 'no-store');
    expect(await db.select().from(visits)).toEqual([]);
    expect(await db.select().from(stamps)).toEqual([]);
    const response = checkoutVisitResponseSchema.parse((await confirm(qr.token).expect(201)).body);
    expect(response.businessDate).toBe('2026-01-01');
    expect(response.stampExpiresAt).toBe('2026-02-01T02:59:45.000Z');
    expect(await db.select().from(visits)).toEqual([
      expect.objectContaining({
        id: response.visitId,
        customerId: customer.id,
        merchantId: merchant.id,
        staffId: staff.id,
        method: 'customer_shows',
      }),
    ]);
    expect(await db.select().from(stamps)).toEqual([
      expect.objectContaining({ id: response.stampId, visitId: response.visitId }),
    ]);
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      {
        event: 'visit.registered',
        visitId: response.visitId,
        merchantId: merchant.id,
        staffId: staff.id,
      },
      expect.any(String),
    );
  });

  it('rn03 admite renovación a los 30 s y rechaza el QR anterior justo al vencer', async () => {
    const { issue, clock, preview, confirm, customerToken } = await setup();
    const first = await issue();
    clock.advance(30_000);
    const second = await issue();
    expect(first.token).not.toBe(second.token);
    await preview(first.token).expect(200);
    clock.advance(30_000);
    await preview(first.token).expect(400).expect('Content-Type', problem);
    await confirm(first.token).expect(400).expect('Content-Type', problem);
    await preview(customerToken).expect(400).expect('Content-Type', problem);
    await preview(second.token).expect(200);
  });

  it('rn02 y rn40 rechazan un segundo sello en el día argentino y habilitan el día siguiente', async () => {
    const { issue, clock, preview, confirm, customer, staff } = await setup();
    const first = await issue();
    const second = await issue();
    const firstVisit = checkoutVisitResponseSchema.parse(
      (await confirm(first.token).expect(201)).body,
    );
    await db
      .update(visits)
      .set({ voided: true, voidedAt: clock.now(), voidedBy: staff.id })
      .where(eq(visits.id, firstVisit.visitId));
    const conflict = await preview(second.token).expect(409).expect('Content-Type', problem);
    expect(conflict.body).toMatchObject({
      code: 'already_visited_today',
      title: 'Este cliente ya sumó el sello de hoy',
    });
    await confirm(second.token).expect(409).expect('Content-Type', problem);
    clock.advance(15_000);
    await confirm(second.token).expect(201);
    const history = await db
      .select()
      .from(visits)
      .where(eq(visits.customerId, customer.id))
      .orderBy(visits.businessDate);
    expect(history.map(({ businessDate }) => businessDate)).toEqual(['2026-01-01', '2026-01-02']);
  });

  it('rn03 dos cajas no pueden consumir el mismo QR aunque sean de comercios distintos', async () => {
    const { issue, confirm, staff, logger } = await setup();
    const qr = await issue();
    const secondMerchant = await createMerchant(db);
    await createMerchantMember(db, secondMerchant.id, { userId: staff.id, role: 'staff' });
    const [first, second] = await Promise.all([
      confirm(qr.token),
      confirm(qr.token, undefined, undefined, secondMerchant.id),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    expect((first.status === 409 ? first : second).body).toMatchObject({ code: 'qr_used' });
    expect(await db.select().from(visits)).toHaveLength(1);
    expect(await db.select().from(stamps)).toHaveLength(1);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('rn02 dos QR distintos simultáneos del mismo cliente dejan una sola visita del día', async () => {
    const { issue, confirm } = await setup();
    const first = await issue();
    const second = await issue();
    const responses = await Promise.all([confirm(first.token), confirm(second.token)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    const conflict = responses.find(({ status }) => status === 409);
    expect(conflict?.headers).toMatchObject({ 'content-type': problem });
    expect(conflict?.body).toMatchObject({ code: 'already_visited_today' });
    expect(await db.select().from(visits)).toHaveLength(1);
    expect(await db.select().from(stamps)).toHaveLength(1);
  });

  it('devuelve el mismo resultado con una clave simultánea y después del vencimiento, y rechaza otro cuerpo', async () => {
    const { issue, confirm, clock, logger } = await setup();
    const qr = await issue();
    const another = await issue();
    const key = 'confirmacion-001';
    const [first, second] = await Promise.all([
      confirm(qr.token, key).expect(201),
      confirm(qr.token, key).expect(201),
    ]);
    expect(second.body).toEqual(first.body);
    clock.advance(61_000);
    expect((await confirm(qr.token, key).expect(201)).body).toEqual(first.body);
    await confirm(another.token, key).expect(422).expect('Content-Type', problem);
    await confirm(qr.token, 'short').expect(400).expect('Content-Type', problem);
    expect(await db.select().from(idempotencyKeys)).toHaveLength(1);
    expect(await db.select().from(stamps)).toHaveLength(1);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('rn08 y rn21 comprueban los permisos de cliente y de caja en cada pedido', async () => {
    const {
      issue,
      preview,
      confirm,
      staff,
      http,
      clock,
      tokenFor,
      merchant,
      customerToken,
      staffToken,
    } = await setup();
    const qr = await issue();
    await http.post(meQr).expect(401).expect('Content-Type', problem);
    await http
      .post(`${route(merchant.id)}/preview`)
      .send({ token: qr.token })
      .expect(401)
      .expect('Content-Type', problem);
    await http
      .post(route(merchant.id))
      .send({ token: qr.token })
      .expect(401)
      .expect('Content-Type', problem);
    await preview('').expect(400).expect('Content-Type', problem);
    const unverified = await createUser(db);
    await http
      .post(meQr)
      .auth(await tokenFor(unverified), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    const admin = await createUser(db, { emailVerifiedAt: clock.now(), role: 'admin' });
    await http
      .post(meQr)
      .auth(await tokenFor(admin), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    await preview(qr.token, customerToken).expect(404).expect('Content-Type', problem);
    const member = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: member.id, role: 'owner' });
    const memberQr = await issue(await tokenFor(member));
    await preview(memberQr.token).expect(403).expect('Content-Type', problem);
    await confirm(memberQr.token).expect(403).expect('Content-Type', problem);
    const staffQr = await issue(staffToken);
    await confirm(staffQr.token).expect(403).expect('Content-Type', problem);
    await preview(qr.token).expect(200);
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    await preview(qr.token).expect(404).expect('Content-Type', problem);
    await confirm(qr.token).expect(404).expect('Content-Type', problem);
    await db.update(merchants).set({ active: true }).where(eq(merchants.id, merchant.id));
    await db.delete(merchantMembers).where(eq(merchantMembers.userId, staff.id));
    await confirm(qr.token).expect(404).expect('Content-Type', problem);
    expect(await db.select().from(visits)).toEqual([]);
  });

  it('rn01 revierte el consumo del QR, la visita y el sello ante un fallo de escritura', async () => {
    let failing = true;
    const { issue, confirm, logger } = await setup({ failStamp: () => failing });
    const qr = await issue();
    const key = 'reintento-rollback';
    await confirm(qr.token, key).expect(500).expect('Content-Type', problem);
    expect(await db.select().from(visits)).toEqual([]);
    expect(await db.select().from(stamps)).toEqual([]);
    expect(await db.select().from(idempotencyKeys)).toEqual([]);
    expect(await db.select({ usedAt: qrTokens.usedAt }).from(qrTokens)).toEqual([{ usedAt: null }]);
    expect(logger.info).not.toHaveBeenCalled();
    failing = false;
    await confirm(qr.token, key).expect(201);
  });

  it('si falta la clave devuelve 503 en las rutas de QR', async () => {
    const { http, customerToken, preview, confirm } = await setup({ qrConfigured: false });
    await http
      .post(meQr)
      .auth(customerToken, { type: 'bearer' })
      .expect(503)
      .expect('Content-Type', problem);
    await preview('qr').expect(503).expect('Content-Type', problem);
    await confirm('qr').expect(503).expect('Content-Type', problem);
  });
});
