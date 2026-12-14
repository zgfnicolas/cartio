import { managedRewardsResponseSchema, rewardResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { menuItems, redemptions, rewards, type users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAdminMerchantTransaction } from '../../src/modules/admin/admin-merchants.repository.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMenuRepository } from '../../src/modules/menu/menu.repository.ts';
import {
  createMerchantRepository,
  lockOwnedMerchant,
} from '../../src/modules/merchants/merchants.repository.ts';
import { createRewardRepository } from '../../src/modules/redemptions/redemptions-rewards.repository.ts';
import { createRewardRouter } from '../../src/modules/redemptions/redemptions-rewards.routes.ts';
import { createRewardService } from '../../src/modules/redemptions/redemptions-rewards.service.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createUser,
} from '../support/fixtures.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET });
const auth = createAuthRepository(db);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});
const merchants = createMerchantRepository(db);
const problem = /application\/problem\+json/;

function makeHttp(hooks: { afterMembership?: () => Promise<void>; beforeLock?: () => void } = {}) {
  const service = createRewardService(
    (run) =>
      db.transaction((tx) =>
        run({
          rewards: createRewardRepository(tx),
          async lockVerifiedOwner({ userId, merchantId }) {
            hooks.beforeLock?.();
            return Boolean(await lockOwnedMerchant(tx, userId, merchantId));
          },
        }),
      ),
    createRewardRepository(db).listForOwner,
  );
  return request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchants: createRewardRouter(service, authenticate, async (id, merchantId) => {
        const membership = await merchants.findMembership(id, merchantId);
        await hooks.afterMembership?.();
        return membership;
      }),
    }),
  );
}

const http = makeHttp();
const pathFor = (merchantId: string) => `/api/v1/merchants/${merchantId}/rewards`;
const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

async function setup(emailVerifiedAt: Date | null = new Date()) {
  const owner = await createUser(db, { emailVerifiedAt });
  const merchant = await createMerchant(db);
  const item = await createMenuItem(db, merchant.id);
  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  return { owner, merchant, item, token: await tokenFor(owner), path: pathFor(merchant.id) };
}

it('rn07 y rn26 crea, edita y desactiva con los límites de costo y conserva los canjes pendientes', async () => {
  const { merchant, item, token, path } = await setup();
  const created = await http
    .post(path)
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: item.id, stampCost: 1, description: 'Café de la casa' })
    .expect(201);
  const reward = rewardResponseSchema.parse(created.body);
  const location = `${path}/${reward.id}`;
  expect(created.headers.location).toBe(location);
  expect(reward).toMatchObject({
    merchantId: merchant.id,
    menuItemId: item.id,
    name: item.name,
    active: true,
  });
  const customer = await createUser(db);
  const [pending] = await db
    .insert(redemptions)
    .values({
      merchantId: merchant.id,
      customerId: customer.id,
      rewardId: reward.id,
      stampCost: 1,
      code: '003456',
    })
    .returning();
  const updated = await http
    .patch(location)
    .auth(token, { type: 'bearer' })
    .send({ stampCost: 50 })
    .expect(200);
  expect(rewardResponseSchema.parse(updated.body)).toEqual({ ...reward, stampCost: 50 });
  const cleared = await http
    .patch(location)
    .auth(token, { type: 'bearer' })
    .send({ description: null })
    .expect(200);
  expect(rewardResponseSchema.parse(cleared.body)).toEqual({
    ...reward,
    stampCost: 50,
    description: null,
  });
  await http.delete(location).auth(token, { type: 'bearer' }).expect(204);
  await http.delete(location).auth(token, { type: 'bearer' }).expect(204);
  const [savedReward] = await db.select().from(rewards).where(eq(rewards.id, reward.id));
  expect(savedReward).toMatchObject({ active: false, stampCost: 50, menuItemId: item.id });
  const [savedRedemption] = await db
    .select()
    .from(redemptions)
    .where(eq(redemptions.id, pending!.id));
  expect(savedRedemption).toMatchObject({ stampCost: 1, status: 'pending' });
});

it('rn26 valida costos, consulta y nombre por defecto y rechaza productos de otro comercio', async () => {
  const { item, token, path } = await setup();
  const other = await setup();
  await db.update(menuItems).set({ name: 'X' }).where(eq(menuItems.id, item.id));
  for (const stampCost of [0, 51, 1.5]) {
    await http
      .post(path)
      .auth(token, { type: 'bearer' })
      .send({ menuItemId: item.id, stampCost })
      .expect(400)
      .expect('Content-Type', problem);
  }
  await http
    .post(path)
    .query({ merchantId: other.merchant.id })
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: item.id, stampCost: 10 })
    .expect(400)
    .expect('Content-Type', problem);
  const invalidName = await http
    .post(path)
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: item.id, stampCost: 10 })
    .expect(400)
    .expect('Content-Type', problem);
  expect(invalidName.body).toMatchObject({ code: 'invalid_reward_name' });
  await http
    .post(path)
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: item.id, name: 'Café especial', stampCost: 10 })
    .expect(201);
  await http
    .post(path)
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: other.item.id, stampCost: 10 })
    .expect(404)
    .expect('Content-Type', problem);
});

it('rn22, rn24 y rn26 lista recompensas privadas y reactiva solo las de productos no archivados', async () => {
  const { item, token, path } = await setup();
  const other = await setup();
  const empty = await http.get(path).auth(token, { type: 'bearer' }).expect(200);
  expect(managedRewardsResponseSchema.parse(empty.body).items).toEqual([]);
  const created = await http
    .post(path)
    .auth(token, { type: 'bearer' })
    .send({ menuItemId: item.id, stampCost: 10, active: false })
    .expect(201);
  const reward = rewardResponseSchema.parse(created.body);
  expect(reward.active).toBe(false);
  await http
    .post(other.path)
    .auth(other.token, { type: 'bearer' })
    .send({ menuItemId: other.item.id, stampCost: 10 })
    .expect(201);
  await http.get(path).expect(401).expect('Content-Type', problem);
  await http
    .get(path)
    .auth(other.token, { type: 'bearer' })
    .expect(404)
    .expect('Content-Type', problem);
  await http
    .get(path)
    .query({ extra: 'inesperado' })
    .auth(token, { type: 'bearer' })
    .expect(400)
    .expect('Content-Type', problem);
  const listed = await http
    .get(path)
    .auth(token, { type: 'bearer' })
    .expect(200)
    .expect('Cache-Control', 'no-store');
  expect(managedRewardsResponseSchema.parse(listed.body).items).toEqual([reward]);
  const location = `${path}/${reward.id}`;
  const active = await http
    .patch(location)
    .auth(token, { type: 'bearer' })
    .send({ active: true })
    .expect(200);
  expect(rewardResponseSchema.parse(active.body).active).toBe(true);
  await http.patch(location).auth(token, { type: 'bearer' }).send({ active: false }).expect(200);
  await db.update(menuItems).set({ archivedAt: new Date() }).where(eq(menuItems.id, item.id));
  await http
    .patch(location)
    .auth(token, { type: 'bearer' })
    .send({ active: true, stampCost: 30 })
    .expect(404);
  const [saved] = await db.select().from(rewards).where(eq(rewards.id, reward.id));
  expect(saved).toMatchObject({ active: false, stampCost: 10 });
});

it('rn22 y rn27 exige sesión y dueño verificado y cubre el aislamiento de las tres rutas', async () => {
  const { merchant, item, token, path } = await setup();
  const unverified = await setup(null);
  const other = await setup();
  const staff = await createUser(db, { emailVerifiedAt: new Date() });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
  const staffToken = await tokenFor(staff);
  const input = { menuItemId: item.id, stampCost: 10 };
  const created = await http.post(path).auth(token, { type: 'bearer' }).send(input).expect(201);
  const { id } = rewardResponseSchema.parse(created.body);
  const ownPath = `${path}/${id}`;
  const foreignPath = `${other.path}/${id}`;
  const unverifiedPath = `${unverified.path}/${id}`;
  for (const call of [
    http.post(path).send(input),
    http.patch(ownPath).send({ stampCost: 20 }),
    http.delete(ownPath),
  ]) {
    await call.expect(401).expect('Content-Type', problem);
  }
  for (const call of [
    http.post(path).send(input),
    http.patch(ownPath).send({ stampCost: 20 }),
    http.delete(ownPath),
  ]) {
    await call.auth(staffToken, { type: 'bearer' }).expect(403).expect('Content-Type', problem);
  }
  for (const call of [
    http.post(unverified.path).send(input),
    http.patch(unverifiedPath).send({ stampCost: 20 }),
    http.delete(unverifiedPath),
  ]) {
    await call
      .auth(unverified.token, { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
  }
  for (const call of [http.patch(foreignPath).send({ stampCost: 20 }), http.delete(foreignPath)]) {
    await call.auth(other.token, { type: 'bearer' }).expect(404).expect('Content-Type', problem);
  }
  await http
    .patch(ownPath)
    .auth(token, { type: 'bearer' })
    .send({})
    .expect(400)
    .expect('Content-Type', problem);
  await http
    .delete(`${path}/invalid`)
    .auth(token, { type: 'bearer' })
    .expect(400)
    .expect('Content-Type', problem);
});

it.each(['transfer', 'deactivate'] as const)(
  'rn20 y rn24 frena una escritura si %s se confirma tras la comprobación del middleware',
  async (change) => {
    const { owner, merchant, item, token, path } = await setup();
    const newOwner = await createUser(db, { emailVerifiedAt: new Date() });
    const response = await http
      .post(path)
      .auth(token, { type: 'bearer' })
      .send({ menuItemId: item.id, stampCost: 10 })
      .expect(201);
    const { id } = rewardResponseSchema.parse(response.body);
    const intervening = makeHttp({
      afterMembership: () =>
        db.transaction(async (tx) => {
          const admin = createAdminMerchantTransaction(tx);
          if (change === 'transfer') {
            await admin.lockTargetOwnerByEmail(newOwner.email);
            await admin.lockMerchant(merchant.id);
            await admin.lockOwnerMembership(merchant.id);
            await admin.removeOwnerMembership(merchant.id, owner.id);
            await admin.promoteOrAssignOwner(merchant.id, newOwner.id);
          } else {
            await admin.lockMerchant(merchant.id);
            await admin.setMerchantActive(merchant.id, false, new Date());
          }
        }),
    });
    await intervening
      .patch(`${path}/${id}`)
      .auth(token, { type: 'bearer' })
      .send({ stampCost: 15 })
      .expect(404)
      .expect('Content-Type', problem);
    const [unchanged] = await db.select().from(rewards).where(eq(rewards.id, id));
    expect(unchanged).toMatchObject({ stampCost: 10, active: true });
  },
);

it.each(['creación', 'reactivación'] as const)(
  'rn26 el archivado concurrente rechaza la %s y deja la recompensa desactivada',
  async (operation) => {
    const { owner, merchant, item, token, path } = await setup();
    const input = { menuItemId: item.id, stampCost: 10 };
    const created = await http.post(path).auth(token, { type: 'bearer' }).send(input).expect(201);
    const { id } = rewardResponseSchema.parse(created.body);
    if (operation === 'reactivación') {
      await http
        .patch(`${path}/${id}`)
        .auth(token, { type: 'bearer' })
        .send({ active: false })
        .expect(200);
    }
    const archived = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const attempting = Promise.withResolvers<void>();
    const archive = db.transaction(async (tx) => {
      const menu = createMenuRepository(tx);
      expect(await menu.lockOwnedMenu(owner.id, merchant.id)).toBe(true);
      expect(await menu.archiveMenuItem(merchant.id, item.id, new Date())).toBe(true);
      archived.resolve();
      await release.promise;
    });
    await Promise.race([archived.promise, archive]);
    const concurrent = makeHttp({ beforeLock: attempting.resolve });
    const request =
      operation === 'creación' ? concurrent.post(path) : concurrent.patch(`${path}/${id}`);
    const pendingWrite = request
      .auth(token, { type: 'bearer' })
      .send(operation === 'creación' ? input : { active: true })
      .expect(404)
      .expect('Content-Type', problem)
      .then((response) => response)
      .finally(release.resolve);
    try {
      await Promise.race([attempting.promise, pendingWrite]);
    } finally {
      release.resolve();
    }
    await Promise.all([archive, pendingWrite]);
    expect(await db.select().from(rewards)).toEqual([
      expect.objectContaining({ id, active: false }),
    ]);
  },
);
