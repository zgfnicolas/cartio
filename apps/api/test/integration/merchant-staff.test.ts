import { randomUUID } from 'node:crypto';
import { merchantStaffListResponseSchema, merchantStaffMemberSchema } from '@cartio/shared';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { merchantMembers, type users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { requireMembership } from '../../src/middlewares/authorization.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantStaffTransaction } from '../../src/modules/merchants/merchants-staff.repository.ts';
import { createMerchantStaffRouter } from '../../src/modules/merchants/merchants-staff.routes.ts';
import { createMerchantStaffService } from '../../src/modules/merchants/merchants-staff.service.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createRedemptionCancellationRepository } from '../../src/modules/redemptions/redemptions-cancellation.repository.ts';
import { createRedemptionCancellationService } from '../../src/modules/redemptions/redemptions-cancellation.service.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/merchants';
const problem = /application\/problem\+json/;
const staffPath = (merchantId: string) => `${root}/${merchantId}/staff`;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

function setup() {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const auth = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
  });
  const merchants = createMerchantRepository(db);
  const findMembership = (userId: string, merchantId: string) =>
    merchants.findMembership(userId, merchantId);
  const logger = { info: vi.fn() };
  const quota = createAccountRateLimits({ now: () => now().getTime() });
  const router = createMerchantStaffRouter(
    createMerchantStaffService({
      transaction: (operation) =>
        db.transaction((tx) =>
          operation({
            staff: createMerchantStaffTransaction(tx),
            redemptions: createRedemptionCancellationService(
              createRedemptionCancellationRepository(tx),
            ),
          }),
        ),
      consumeLookupQuota: (ownerId) => quota.consumeStaffLookup(ownerId),
      remainingLookups: (ownerId) => quota.remainingStaffLookups(ownerId),
      logger,
      now,
    }),
    authenticate,
    findMembership,
  );
  router.get(
    '/:merchantId/test-staff-access',
    authenticate,
    requireMembership(['staff'], findMembership),
    (_req, res) => {
      res.status(204).end();
    },
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchants: router,
    }),
  );
  return {
    http,
    clock,
    logger,
    tokenFor: (user: typeof users.$inferSelect) =>
      tokens.sign({
        userId: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      }),
  };
}

async function setupOwnedMerchant() {
  const app = setup();
  const merchant = await createMerchant(db);
  const owner = await createUser(db, { emailVerifiedAt: app.clock.now() });
  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  const token = await app.tokenFor(owner);
  return {
    ...app,
    merchant,
    owner,
    token,
    add: (email: string, merchantId = merchant.id) =>
      app.http.post(staffPath(merchantId)).auth(token, { type: 'bearer' }).send({ email }),
    list: () => app.http.get(staffPath(merchant.id)).auth(token, { type: 'bearer' }),
    remove: (userId: string) =>
      app.http.delete(`${staffPath(merchant.id)}/${userId}`).auth(token, { type: 'bearer' }),
  };
}

describe('gestión de empleados del comercio', () => {
  it('rn21 agrega y lista por email normalizado y revoca solo esa membresía con el mismo token', async () => {
    const { add, list, remove, http, tokenFor, logger, clock, merchant, owner } =
      await setupOwnedMerchant();
    const employee = await createUser(db, {
      email: 'caja@example.test',
      emailVerifiedAt: clock.now(),
    });
    const second = await createMerchant(db);
    await createMerchantMember(db, second.id, { userId: employee.id, role: 'staff' });
    const employeeToken = await tokenFor(employee);
    const access = (id: string) =>
      http.get(`${root}/${id}/test-staff-access`).auth(employeeToken, { type: 'bearer' });
    const member = {
      userId: employee.id,
      name: employee.name,
      email: employee.email,
      since: expect.any(String) as string,
    };

    await access(merchant.id).expect(404).expect('Content-Type', problem);
    expect(
      merchantStaffMemberSchema.parse((await add(' CAJA@Example.Test ').expect(201)).body),
    ).toEqual(member);
    const response = await list().expect(200).expect('Cache-Control', 'no-store');
    expect(merchantStaffListResponseSchema.parse(response.body)).toEqual({
      staff: [member],
      lookupsRemaining: 19,
    });
    await access(merchant.id).expect(204);
    await remove(owner.id).expect(404).expect('Content-Type', problem);
    await remove(employee.id).expect(204);
    await access(merchant.id).expect(404).expect('Content-Type', problem);
    await access(second.id).expect(204);
    await list().expect(200, { staff: [], lookupsRemaining: 19 });
    expect(logger.info.mock.calls).toEqual([
      [
        { event: 'staff.added', ownerId: owner.id, merchantId: merchant.id, userId: employee.id },
        expect.any(String),
      ],
      [
        { event: 'staff.removed', ownerId: owner.id, merchantId: merchant.id, userId: employee.id },
        expect.any(String),
      ],
    ]);
  });

  it('rn21 y rn27 dan el mismo error para cuentas sin verificar, dadas de baja, admins e inexistentes', async () => {
    const { add, list, clock, logger } = await setupOwnedMerchant();
    const unverified = await createUser(db);
    const deactivated = await createUser(db, {
      emailVerifiedAt: clock.now(),
      deactivatedAt: clock.now(),
    });
    const admin = await createUser(db, { emailVerifiedAt: clock.now(), role: 'admin' });

    for (const email of [
      unverified.email,
      deactivated.email,
      admin.email,
      'inexistente@example.test',
    ]) {
      const response = await add(email).expect(404).expect('Content-Type', problem);
      expect(response.body).toMatchObject({
        status: 404,
        code: 'staff_account_unavailable',
        title: 'No hay una cuenta verificada con ese email',
      });
    }
    await add('sin-arroba').expect(400).expect('Content-Type', problem);
    await list().expect(200, { staff: [], lookupsRemaining: 16 });
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rnf08 limita a 20 búsquedas entre comercios de un mismo dueño y vence con el reloj', async () => {
    const { add, list, clock, owner, http, tokenFor } = await setupOwnedMerchant();
    const second = await createMerchant(db);
    await createMerchantMember(db, second.id, { userId: owner.id, role: 'owner' });
    const independent = await createMerchant(db);
    const otherOwner = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, independent.id, { userId: otherOwner.id, role: 'owner' });
    const email = 'inexistente@example.test';
    await list().expect(200, { staff: [], lookupsRemaining: 20 });
    for (let attempt = 0; attempt < 20; attempt += 1) {
      await add(email, attempt % 2 ? second.id : undefined)
        .expect(404)
        .expect('Content-Type', problem);
    }
    await list().expect(200, { staff: [], lookupsRemaining: 0 });
    await add(email, second.id)
      .expect(429)
      .expect('Retry-After', '3600')
      .expect('Content-Type', problem);
    await http
      .post(staffPath(independent.id))
      .auth(await tokenFor(otherOwner), { type: 'bearer' })
      .send({ email })
      .expect(404)
      .expect('Content-Type', problem);
    clock.advance(3_600_000);
    await http
      .post(staffPath(second.id))
      .auth(await tokenFor(owner), { type: 'bearer' })
      .send({ email })
      .expect(404)
      .expect('Content-Type', problem);
  });

  it('rn21 conserva una sola membresía bajo dos altas simultáneas y no degrada al dueño', async () => {
    const { add, clock, merchant, owner, logger } = await setupOwnedMerchant();
    const candidate = await createUser(db, { emailVerifiedAt: clock.now() });
    const responses = await Promise.all([add(candidate.email), add(candidate.email)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(responses.find(({ status }) => status === 409)?.headers).toMatchObject({
      'content-type': problem,
    });
    await add(owner.email).expect(409).expect('Content-Type', problem);
    const members = await db
      .select()
      .from(merchantMembers)
      .where(
        and(eq(merchantMembers.merchantId, merchant.id), eq(merchantMembers.userId, candidate.id)),
      );
    expect(members).toEqual([expect.objectContaining({ userId: candidate.id, role: 'staff' })]);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('rn21, rn22 y rn24 restringen las tres operaciones al dueño verificado del comercio activo', async () => {
    const { http, clock, tokenFor, merchant, token } = await setupOwnedMerchant();
    const employee = await createUser(db, { emailVerifiedAt: clock.now() });
    const outsider = await createUser(db, { emailVerifiedAt: clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });
    const unverified = await createUser(db);
    const inactive = await createMerchant(db, { active: false });
    const unverifiedMerchant = await createMerchant(db);
    await createMerchantMember(db, merchant.id, { userId: employee.id, role: 'staff' });
    await createMerchantMember(db, inactive.id, { userId: outsider.id, role: 'owner' });
    await createMerchantMember(db, unverifiedMerchant.id, { userId: unverified.id, role: 'owner' });
    const requests = (merchantId: string) => [
      http.get(staffPath(merchantId)),
      http.post(staffPath(merchantId)).send({ email: employee.email }),
      http.delete(`${staffPath(merchantId)}/${employee.id}`),
    ];
    for (const call of requests(merchant.id))
      await call.expect(401).expect('Content-Type', problem);
    for (const [user, id, status] of [
      [employee, merchant.id, 403],
      [outsider, merchant.id, 404],
      [admin, merchant.id, 404],
      [outsider, inactive.id, 404],
      [unverified, unverifiedMerchant.id, 403],
    ] as const) {
      const bearer = await tokenFor(user);
      for (const call of requests(id)) {
        await call.auth(bearer, { type: 'bearer' }).expect(status).expect('Content-Type', problem);
      }
    }
    await http
      .get(staffPath('uuid-invalido'))
      .auth(token, { type: 'bearer' })
      .expect(400)
      .expect('Content-Type', problem);
    await http
      .delete(`${staffPath(merchant.id)}/uuid-invalido`)
      .auth(token, { type: 'bearer' })
      .expect(400)
      .expect('Content-Type', problem);
    await http
      .delete(`${staffPath(merchant.id)}/${randomUUID()}`)
      .auth(token, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
  });
});
