import { randomBytes } from 'node:crypto';
import {
  checkoutVisitResponseSchema,
  customerQrResponseSchema,
  merchantQrResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import pino from 'pino';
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
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createCheckoutRepository } from '../../src/modules/stamps/stamps-checkout.repository.ts';
import {
  createCheckoutRouter,
  createCustomerQrRouter,
} from '../../src/modules/stamps/stamps-checkout.routes.ts';
import { createCheckoutService } from '../../src/modules/stamps/stamps-checkout.service.ts';
import { createCheckoutQrTokens } from '../../src/modules/stamps/stamps-qr-token.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const qrSecret = randomBytes(32).toString('hex');
const meQr = '/api/v1/me/qr';
const problem = /application\/problem\+json/;
const route = (merchantId: string) => `/api/v1/merchants/${merchantId}/visits`;
const merchantQrRoute = (merchantId: string) => `/api/v1/merchants/${merchantId}/qr`;

async function pointAt(merchant: { location: { x: number; y: number } }, meters: number) {
  const { x, y } = merchant.location;
  const { rows } = await db.execute<{ lat: number; lng: number }>(sql`
    SELECT ST_Y(projected) AS lat, ST_X(projected) AS lng
    FROM (SELECT ST_Project(ST_SetSRID(ST_MakePoint(${x}, ${y}),4326)::geography,
               ${meters}::float8, 0::float8)::geometry AS projected) AS point
  `);
  const [row] = rows;
  if (!row) throw new Error('No se generó el punto de prueba');
  return { ...row, accuracy: 100 };
}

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
    tokens: options.qrConfigured === false ? undefined : createCheckoutQrTokens(qrSecret),
    timeZone: 'America/Argentina/Buenos_Aires',
    logger,
    now,
  });
  const memberships = createMerchantRepository(db);
  const limits = createAccountRateLimits({ now: () => now().getTime() });
  const requestLogs: string[] = [];
  const requestLogger = pino(
    { level: 'info' },
    { write: (line: string) => requestLogs.push(line) },
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      requestLogger,
      profile: createCustomerQrRouter(service, authenticate),
      merchants: createCheckoutRouter(
        service,
        authenticate,
        (userId, merchantId) => memberships.findMembership(userId, merchantId),
        (customerId) => limits.consumeMerchantQrScan(customerId),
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
    requestLogs,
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
    async issueMerchant(this: void, access = staffToken, merchantId = merchant.id) {
      const result = await http
        .post(merchantQrRoute(merchantId))
        .auth(access, { type: 'bearer' })
        .expect(201);
      return merchantQrResponseSchema.parse(result.body);
    },
    status: (jti: string, access = staffToken, merchantId = merchant.id) =>
      http.get(`${merchantQrRoute(merchantId)}/${jti}`).auth(access, { type: 'bearer' }),
    scan(
      this: void,
      token: string,
      location: { lng: number; lat: number; accuracy: number },
      key?: string,
      access = customerToken,
      merchantId = merchant.id,
    ) {
      const call = http
        .post(`${route(merchantId)}/scan`)
        .auth(access, { type: 'bearer' })
        .send({ token, location });
      return key ? call.set('Idempotency-Key', key) : call;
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

describe('QR del comercio y geocerca', () => {
  it('rn03 permite renovar después de 30 s, consulta estado y purga solo QR vencidos sin uso', async () => {
    const { issueMerchant, clock, scan, status, merchant, customer, staff } = await setup();
    const first = await issueMerchant();
    expect(Date.parse(first.expiresAt) - clock.now().getTime()).toBe(60_000);
    await status(first.jti).expect(200, { status: 'pending' }).expect('Cache-Control', 'no-store');
    clock.advance(30_000);
    const second = await issueMerchant();
    expect(second.jti).not.toBe(first.jti);
    await status(first.jti).expect(200, { status: 'pending' });
    await scan(second.token, await pointAt(merchant, 149)).expect(201);
    await status(second.jti).expect(200, { status: 'used', firstName: 'Ana' });
    clock.advance(60_000);
    await status(first.jti).expect(200, { status: 'expired' });
    await scan(first.token, await pointAt(merchant, 149))
      .expect(400)
      .expect('Content-Type', problem);
    await issueMerchant();
    await status(first.jti).expect(404).expect('Content-Type', problem);
    await status(second.jti).expect(200, { status: 'used', firstName: 'Ana' });
    const [token] = await db.select().from(qrTokens).where(eq(qrTokens.jti, second.jti));
    expect(token).toMatchObject({ type: 'merchant', issuedBy: staff.id, usedBy: customer.id });
  });

  it('rn04 cubre los 149, 150 y 151 m y el límite de 100 m de precisión', async () => {
    const { issueMerchant, scan, status, merchant, staff, customer, requestLogs } = await setup();
    const qr = await issueMerchant();
    const inside = await pointAt(merchant, 149);
    const outside = await pointAt(merchant, 151);
    const tooFar = await scan(qr.token, outside).expect(403).expect('Content-Type', problem);
    expect(tooFar.body).toMatchObject({ code: 'outside_geofence' });
    const imprecise = await scan(qr.token, { ...inside, accuracy: 100.1 })
      .expect(400)
      .expect('Content-Type', problem);
    expect(imprecise.body).toMatchObject({
      code: 'inaccurate_location',
      title: 'Activá la ubicación precisa',
    });
    await scan(qr.token, { ...inside, lat: 91 })
      .expect(400)
      .expect('Content-Type', problem);
    await status(qr.jti).expect(200, { status: 'pending' });
    const response = checkoutVisitResponseSchema.parse(
      (await scan(qr.token, inside, 'geocerca-correcta').expect(201)).body,
    );
    expect(await db.select().from(visits)).toEqual([
      expect.objectContaining({
        id: response.visitId,
        customerId: customer.id,
        merchantId: merchant.id,
        staffId: staff.id,
        method: 'customer_scans',
      }),
    ]);
    expect(await db.select().from(stamps)).toEqual([
      expect.objectContaining({ id: response.stampId, visitId: response.visitId }),
    ]);
    const [saved] = await db.select().from(idempotencyKeys);
    expect(saved?.requestHash).toMatch(/^[a-f0-9]{64}$/);
    expect(saved?.response).toEqual(response);
    const logs = requestLogs.join('\n');
    expect(logs).toContain('/visits/scan');
    for (const value of [inside.lat, inside.lng, outside.lat, outside.lng])
      expect(logs).not.toContain(String(value));
    expect(logs).not.toMatch(/"(lat|lng|location|accuracy)"\s*:/);
    expect(logs).not.toContain(qr.token);
    const edgeMerchant = await createMerchant(db, { location: { x: 0, y: 0 } });
    await createMerchantMember(db, edgeMerchant.id, { userId: staff.id, role: 'staff' });
    const boundaryQr = await issueMerchant(undefined, edgeMerchant.id);
    await scan(
      boundaryQr.token,
      await pointAt(edgeMerchant, 150),
      undefined,
      undefined,
      edgeMerchant.id,
    ).expect(201);
  });

  it('rnf08 cuenta rechazos, limita la solicitud 11 por cliente y restablece el cupo', async () => {
    const { issueMerchant, scan, clock, merchant, tokenFor } = await setup();
    const qr = await issueMerchant();
    const location = await pointAt(merchant, 151);
    for (let i = 0; i < 10; i += 1) {
      await scan(qr.token, location).expect(403).expect('Content-Type', problem);
    }
    await scan(qr.token, location)
      .expect(429)
      .expect('Retry-After', '60')
      .expect('Content-Type', problem);
    const other = await createUser(db, { emailVerifiedAt: clock.now() });
    await scan(qr.token, location, undefined, await tokenFor(other)).expect(403);
    clock.advance(60_000);
    const next = await issueMerchant();
    await scan(next.token, location).expect(403).expect('Content-Type', problem);
  });

  it('rn01 y rn03 registran un único sello en reintentos simultáneos y rechazan cambios de ubicación', async () => {
    const { issueMerchant, scan, clock, merchant, logger } = await setup();
    const qr = await issueMerchant();
    const location = await pointAt(merchant, 149);
    const key = 'escaneo-repetido';
    const [first, second] = await Promise.all([
      scan(qr.token, location, key).expect(201),
      scan(qr.token, location, key).expect(201),
    ]);
    expect(second.body).toEqual(first.body);
    await scan(qr.token, location).expect(409).expect('Content-Type', problem);
    clock.advance(61_000);
    expect((await scan(qr.token, location, key).expect(201)).body).toEqual(first.body);
    await scan(qr.token, { ...location, accuracy: 99 }, key)
      .expect(422)
      .expect('Content-Type', problem);
    expect(await db.select().from(stamps)).toHaveLength(1);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('rn02 impide que el mismo cliente sume dos veces alternando el QR de caja y el QR del cliente', async () => {
    const { issueMerchant, issue, scan, confirm, merchant } = await setup();
    const merchantQr = await issueMerchant();
    const customerQr = await issue();
    const location = await pointAt(merchant, 149);
    await scan(merchantQr.token, location).expect(201);
    const cashier = await confirm(customerQr.token).expect(409).expect('Content-Type', problem);
    expect(cashier.body).toMatchObject({
      code: 'already_visited_today',
      title: 'Este cliente ya sumó el sello de hoy',
    });
    const nextQr = await issueMerchant();
    const client = await scan(nextQr.token, location).expect(409).expect('Content-Type', problem);
    expect(client.body).toMatchObject({
      code: 'already_visited_today',
      title: 'Ya sumaste el sello de hoy',
    });
    expect(await db.select().from(visits)).toHaveLength(1);
    expect(await db.select().from(stamps)).toHaveLength(1);
  });

  it('rn03 admite un solo escaneo simultáneo del QR del comercio entre dos clientes', async () => {
    const { issueMerchant, scan, clock, merchant, tokenFor } = await setup();
    const qr = await issueMerchant();
    const location = await pointAt(merchant, 149);
    const second = await createUser(db, { emailVerifiedAt: clock.now() });
    const secondToken = await tokenFor(second);
    const responses = await Promise.all([
      scan(qr.token, location),
      scan(qr.token, location, undefined, secondToken),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(responses.find(({ status }) => status === 409)?.body).toMatchObject({ code: 'qr_used' });
    expect(await db.select().from(visits)).toHaveLength(1);
    expect(await db.select().from(stamps)).toHaveLength(1);
  });

  it('rn08, rn21 y rn24 aíslan el QR por comercio y caja y comprueban los permisos vigentes', async () => {
    const {
      issueMerchant,
      status,
      scan,
      http,
      merchant,
      clock,
      tokenFor,
      staff,
      staffToken,
      customerToken,
    } = await setup();
    const qr = await issueMerchant();
    const location = await pointAt(merchant, 149);
    await http.post(merchantQrRoute(merchant.id)).expect(401).expect('Content-Type', problem);
    await http
      .post(merchantQrRoute(merchant.id))
      .auth(customerToken, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .get(`${merchantQrRoute(merchant.id)}/${qr.jti}`)
      .expect(401)
      .expect('Content-Type', problem);
    await http
      .post(`${route(merchant.id)}/scan`)
      .send({ token: qr.token, location })
      .expect(401)
      .expect('Content-Type', problem);
    await http
      .post(merchantQrRoute('uuid-invalido'))
      .auth(staffToken, { type: 'bearer' })
      .expect(400)
      .expect('Content-Type', problem);
    await status('uuid-invalido').expect(400).expect('Content-Type', problem);
    const anotherMerchant = await createMerchant(db);
    await createMerchantMember(db, anotherMerchant.id, { userId: staff.id, role: 'staff' });
    await status(qr.jti, staffToken, anotherMerchant.id)
      .expect(404)
      .expect('Content-Type', problem);
    await scan(qr.token, location, undefined, customerToken, anotherMerchant.id)
      .expect(400)
      .expect('Content-Type', problem);
    const otherStaff = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: otherStaff.id, role: 'owner' });
    const otherStaffToken = await tokenFor(otherStaff);
    await status(qr.jti, otherStaffToken).expect(404).expect('Content-Type', problem);
    await scan(qr.token, location, undefined, otherStaffToken)
      .expect(403)
      .expect('Content-Type', problem);
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    await status(qr.jti).expect(404).expect('Content-Type', problem);
    await scan(qr.token, location).expect(404).expect('Content-Type', problem);
    await db.update(merchants).set({ active: true }).where(eq(merchants.id, merchant.id));
    await db.delete(merchantMembers).where(eq(merchantMembers.userId, staff.id));
    await status(qr.jti).expect(404).expect('Content-Type', problem);
    await scan(qr.token, location).expect(400).expect('Content-Type', problem);
    expect(await db.select().from(stamps)).toEqual([]);
  });
});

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
