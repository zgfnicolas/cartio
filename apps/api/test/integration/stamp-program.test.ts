import { stampProgramResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { merchantTypes, stampPrograms, stamps, type users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createStampProgramRepository } from '../../src/modules/stamps/stamps-program.repository.ts';
import { createStampProgramRouter } from '../../src/modules/stamps/stamps-program.routes.ts';
import { createStampProgramService } from '../../src/modules/stamps/stamps-program.service.ts';
import {
  createMerchant,
  createMerchantMember,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/merchants';
const problem = /application\/problem\+json/;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

const createTestMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

function setup() {
  const clock = new TestClock(new Date('2026-12-06T15:00:00.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const merchantRepository = createMerchantRepository(db);
  const router = createStampProgramRouter(
    createStampProgramService({ repository: createStampProgramRepository(db), now }),
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
    (userId, merchantId) => merchantRepository.findMembership(userId, merchantId),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      stampProgram: router,
    }),
  );
  const tokenFor = (user: typeof users.$inferSelect) =>
    tokens.sign({
      userId: user.id,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
    });
  return {
    clock,
    http,
    tokenFor,
    get: (merchantId: string, token: string) =>
      http.get(`${root}/${merchantId}/stamp-program`).set('Authorization', `Bearer ${token}`),
    put: (merchantId: string, token: string, body: unknown) =>
      http
        .put(`${root}/${merchantId}/stamp-program`)
        .set('Authorization', `Bearer ${token}`)
        .send(body as object),
  };
}

async function ownerOf(merchantId: string, context: ReturnType<typeof setup>) {
  const user = await createUser(db, { emailVerifiedAt: context.clock.now() });
  await createMerchantMember(db, merchantId, { userId: user.id, role: 'owner' });
  return { user, token: await context.tokenFor(user) };
}

const storedProgram = async (merchantId: string) =>
  db
    .select({ expirationDays: stampPrograms.expirationDays, updatedAt: stampPrograms.updatedAt })
    .from(stampPrograms)
    .where(eq(stampPrograms.merchantId, merchantId));

describe('programa de sellos', () => {
  it('rn06 sin programa guardado el dueño ve 180 días y puede guardar los bordes 30 y 365', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const { user, token } = await ownerOf(merchant.id, context);

    const initial = await context.get(merchant.id, token).expect(200);
    expect(initial.headers['cache-control']).toBe('no-store');
    expect(stampProgramResponseSchema.parse(initial.body)).toEqual({
      expirationDays: 180,
      updatedAt: null,
    });

    const first = await context.put(merchant.id, token, { expirationDays: 30 }).expect(200);
    expect(first.headers['cache-control']).toBe('no-store');
    expect(stampProgramResponseSchema.parse(first.body)).toEqual({
      expirationDays: 30,
      updatedAt: context.clock.now().toISOString(),
    });

    // Al día siguiente el access token de 15 minutos ya venció: se pide uno nuevo.
    context.clock.set(new Date('2026-12-07T15:00:00.000Z'));
    const nextDayToken = await context.tokenFor(user);
    await context.put(merchant.id, nextDayToken, { expirationDays: 365 }).expect(200);
    const read = await context.get(merchant.id, nextDayToken).expect(200);
    expect(stampProgramResponseSchema.parse(read.body)).toEqual({
      expirationDays: 365,
      updatedAt: '2026-12-07T15:00:00.000Z',
    });
    expect(await storedProgram(merchant.id)).toEqual([
      { expirationDays: 365, updatedAt: new Date('2026-12-07T15:00:00.000Z') },
    ]);
  });

  it('rn06 rechaza 29, 366 y valores no enteros sin tocar el programa', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    await db.insert(stampPrograms).values({ merchantId: merchant.id, expirationDays: 90 });
    const { token } = await ownerOf(merchant.id, context);
    for (const body of [
      { expirationDays: 29 },
      { expirationDays: 366 },
      { expirationDays: 30.5 },
      { expirationDays: '60' },
      { expirationDays: 60, merchantId: merchant.id },
      {},
    ]) {
      const response = await context
        .put(merchant.id, token, body)
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body, JSON.stringify(body)).toMatchObject({ code: 'validation_failed' });
    }
    expect(await storedProgram(merchant.id)).toMatchObject([{ expirationDays: 90 }]);
  });

  it('rn06 el cambio vale para los sellos nuevos: un sello existente conserva su vencimiento', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const { user: owner, token } = await ownerOf(merchant.id, context);
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const visit = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: owner.id,
      businessDate: '2026-12-06',
      clock: context.clock,
    });
    const stamp = await createStamp(db, visit, context.clock);

    await context.put(merchant.id, token, { expirationDays: 30 }).expect(200);

    const [stored] = await db
      .select({ expiresAt: stamps.expiresAt })
      .from(stamps)
      .where(eq(stamps.id, stamp.id));
    expect(stored?.expiresAt).toEqual(stamp.expiresAt);
    expect(stamp.expiresAt).toEqual(new Date('2027-06-04T15:00:00.000Z'));
  });

  it('rn06 rn22 rn24 y rn27 solo el dueño verificado de un comercio activo ve y cambia el plazo', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant();
    const inactive = await createTestMerchant({ active: false });
    const { user: owner, token } = await ownerOf(merchant.id, context);
    const body = { expirationDays: 60 };

    await context.http
      .get(`${root}/${merchant.id}/stamp-program`)
      .expect(401)
      .expect('Content-Type', problem);
    await context.http
      .put(`${root}/${merchant.id}/stamp-program`)
      .send(body)
      .expect(401)
      .expect('Content-Type', problem);

    // Empleado del comercio: no es dueño.
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    const staffToken = await context.tokenFor(staff);
    await context.get(merchant.id, staffToken).expect(403).expect('Content-Type', problem);
    await context.put(merchant.id, staffToken, body).expect(403).expect('Content-Type', problem);

    // Dueño sin email verificado.
    const unverified = await createUser(db);
    await createMerchantMember(db, otherMerchant.id, { userId: unverified.id, role: 'owner' });
    await context
      .put(otherMerchant.id, await context.tokenFor(unverified), body)
      .expect(403)
      .expect('Content-Type', problem);

    // Dueño de otro comercio, cliente sin membresía, comercio desactivado y admin (RN-27): 404.
    await context.get(otherMerchant.id, token).expect(404).expect('Content-Type', problem);
    await context.put(otherMerchant.id, token, body).expect(404).expect('Content-Type', problem);
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await context.put(merchant.id, await context.tokenFor(customer), body).expect(404);
    await createMerchantMember(db, inactive.id, { userId: owner.id, role: 'owner' });
    await context.put(inactive.id, token, body).expect(404);
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    await context.put(merchant.id, await context.tokenFor(admin), body).expect(404);

    // Identificador inválido.
    await context.put('no-es-un-uuid', token, body).expect(400).expect('Content-Type', problem);

    expect(await storedProgram(merchant.id)).toEqual([]);
    expect(await storedProgram(otherMerchant.id)).toEqual([]);
    expect(await storedProgram(inactive.id)).toEqual([]);
  });

  it('rn24 la escritura revalida en la base: si el comercio se desactivó después del permiso, no guarda', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const { user } = await ownerOf(merchant.id, context);
    const repository = createStampProgramRepository(db);
    await db.execute(sql`UPDATE merchants SET active = false WHERE id = ${merchant.id}`);
    await expect(
      repository.upsertOwnedProgram(user.id, merchant.id, 60, context.clock.now()),
    ).resolves.toBeUndefined();
    expect(await storedProgram(merchant.id)).toEqual([]);
  });
});
