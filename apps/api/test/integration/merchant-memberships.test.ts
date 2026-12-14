import { merchantMembershipsResponseSchema } from '@cartio/shared';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import type { users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantMembershipsRepository } from '../../src/modules/merchants/merchants-memberships.repository.ts';
import { createMerchantMembershipsRouter } from '../../src/modules/merchants/merchants-memberships.routes.ts';
import { createMerchantMembershipsService } from '../../src/modules/merchants/merchants-memberships.service.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET });
const auth = createAuthRepository(db);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});
const service = createMerchantMembershipsService(createMerchantMembershipsRepository(db));
const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createMerchantMembershipsRouter(service, authenticate),
  }),
);
const path = '/api/v1/me/merchant-memberships';
const problem = /application\/problem\+json/;
const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

it('rn21 y rn24 devuelve solo las membresías propias e indica qué comercios están desactivados', async () => {
  const operator = await createUser(db, { emailVerifiedAt: new Date() });
  const outsider = await createUser(db, { emailVerifiedAt: new Date() });
  const active = await createMerchant(db, { name: 'Café A' });
  const inactive = await createMerchant(db, { name: 'Café B', active: false });
  const foreign = await createMerchant(db, { name: 'Café C' });
  await createMerchantMember(db, active.id, { userId: operator.id, role: 'staff' });
  await createMerchantMember(db, inactive.id, { userId: operator.id, role: 'owner' });
  await createMerchantMember(db, foreign.id, { userId: outsider.id, role: 'owner' });
  const result = await http
    .get(path)
    .auth(await tokenFor(operator), { type: 'bearer' })
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(merchantMembershipsResponseSchema.parse(result.body)).toEqual({
    items: [
      { merchantId: active.id, name: active.name, role: 'staff', active: true },
      { merchantId: inactive.id, name: inactive.name, role: 'owner', active: false },
    ],
  });
});

it('rn22 y rn27 exige sesión de cliente verificado y rechaza un identificador enviado por consulta', async () => {
  const verified = await createUser(db, { emailVerifiedAt: new Date() });
  const unverified = await createUser(db);
  const admin = await createUser(db, { role: 'admin', emailVerifiedAt: new Date() });
  await http.get(path).expect(401).expect('Content-Type', problem);
  for (const user of [unverified, admin]) {
    await http
      .get(path)
      .auth(await tokenFor(user), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
  }
  const token = await tokenFor(verified);
  await http
    .get(path)
    .auth(token, { type: 'bearer' })
    .query({ userId: admin.id })
    .expect(400)
    .expect('Content-Type', problem);
  await http.get(path).auth(token, { type: 'bearer' }).expect(200, { items: [] });
});
