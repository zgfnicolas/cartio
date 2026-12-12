import { customerRedemptionsListResponseSchema, redemptionResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  idempotencyKeys,
  merchantMembers,
  redemptions,
  rewards,
  stamps,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createRedemptionRepository } from '../../src/modules/redemptions/redemptions.repository.ts';
import { createCustomerRedemptionsRouter } from '../../src/modules/redemptions/redemptions.routes.ts';
import { createRedemptionService } from '../../src/modules/redemptions/redemptions.service.ts';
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
const baseNow = new Date('2026-01-10T15:00:00.000Z');
let currentNow = new Date(baseNow);
const stampClock = new TestClock(new Date('2026-01-01T15:00:00.000Z'));

const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now: () => currentNow });
const auth = createAuthRepository(db, () => currentNow);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});

let rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
const logger = { info: vi.fn() };
const service = createRedemptionService({
  repository: createRedemptionRepository(db),
  consumeRedemptionRequest: (customerId) => rateLimits.consumeRedemptionRequest(customerId),
  logger,
  now: () => currentNow,
});

const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createCustomerRedemptionsRouter(service, authenticate),
  }),
);

const collectionPath = '/api/v1/me/redemptions';
const problem = /application\/problem\+json/;
const missingId = '00000000-0000-4000-8000-000000000999';
const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

function expectProblem(response: request.Response, status: number, code?: string) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(problem);
  expect(response.body).toMatchObject({ status, ...(code ? { code } : {}) });
}

async function grantStamps(
  customerId: string,
  merchantId: string,
  staffId: string,
  count: number,
  options: { expiresAt?: Date; voided?: boolean; dayOffset?: number } = {},
) {
  const created: (typeof stamps.$inferSelect)[] = [];
  for (let index = 0; index < count; index += 1) {
    const day = (options.dayOffset ?? 1) + index;
    const visit = await createVisit(db, {
      customerId,
      merchantId,
      staffId,
      businessDate: `2026-01-${String(day).padStart(2, '0')}`,
      clock: stampClock,
    });
    const stamp = await createStamp(db, visit, stampClock);
    if (options.expiresAt) {
      await db.update(stamps).set({ expiresAt: options.expiresAt }).where(eq(stamps.id, stamp.id));
    }
    if (options.voided) {
      await db
        .update(visits)
        .set({ voided: true, voidedAt: baseNow, voidedBy: staffId, voidReason: 'Error de caja' })
        .where(eq(visits.id, visit.id));
      await db.update(stamps).set({ voidedAt: baseNow }).where(eq(stamps.id, stamp.id));
    }
    created.push(stamp);
  }
  return created;
}

const verifiedAt = new Date('2026-01-01T00:00:00.000Z');
const createVerifiedUser = (overrides: Partial<typeof users.$inferInsert> = {}) =>
  createUser(db, { emailVerifiedAt: verifiedAt, ...overrides });

async function createRewardFixture(
  merchantId: string,
  options: { name?: string; stampCost?: number; active?: boolean; menuItemId?: string } = {},
) {
  const menuItemId = options.menuItemId ?? (await createMenuItem(db, merchantId)).id;
  const [reward] = await db
    .insert(rewards)
    .values({
      merchantId,
      menuItemId,
      name: options.name ?? 'Café con leche',
      stampCost: options.stampCost ?? 3,
      active: options.active ?? true,
    })
    .returning();
  if (!reward) throw new Error('No se pudo crear la recompensa de prueba');
  return reward;
}

beforeEach(async () => {
  currentNow = new Date(baseNow);
  rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
  logger.info.mockClear();
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});

afterAll(async () => db.$client.end());

it('rn07 pide un canje con código de 6 dígitos, vencimiento a 15 min, costo congelado y auditoría sin código', async () => {
  const customer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchant = await createMerchant(db, { name: 'Cafetería Andén' });
  const reward = await createRewardFixture(merchant.id, { stampCost: 3 });
  await grantStamps(customer.id, merchant.id, staff.id, 3);

  const response = await http
    .post(collectionPath)
    .set('Authorization', `Bearer ${await tokenFor(customer)}`)
    .send({ rewardId: reward.id });

  expect(response.status).toBe(201);
  expect(response.headers['cache-control']).toBe('no-store');
  const created = redemptionResponseSchema.parse(response.body);
  expect(response.headers.location).toBe(`${collectionPath}/${created.id}`);
  expect(created).toMatchObject({
    merchant: { id: merchant.id, name: 'Cafetería Andén' },
    reward: { id: reward.id, name: 'Café con leche' },
    stampCost: 3,
    status: 'pending',
    createdAt: '2026-01-10T15:00:00.000Z',
    expiresAt: '2026-01-10T15:15:00.000Z',
    deliveredAt: null,
    cancelledAt: null,
  });
  expect(created.code).toMatch(/^[0-9]{6}$/);

  // Cambiar el costo o desactivar la recompensa después no modifica ni cancela el pendiente (RN-07, RN-26).
  await db.update(rewards).set({ stampCost: 10, active: false }).where(eq(rewards.id, reward.id));
  const detail = await http
    .get(`${collectionPath}/${created.id}`)
    .set('Authorization', `Bearer ${await tokenFor(customer)}`);
  expect(detail.status).toBe(200);
  expect(redemptionResponseSchema.parse(detail.body)).toMatchObject({
    stampCost: 3,
    status: 'pending',
  });

  // Un milisegundo antes del vencimiento (15:14:59.999Z) sigue vigente y se puede cancelar.
  currentNow = new Date('2026-01-10T15:14:59.999Z');
  const bearerBeforeExpiry = `Bearer ${await tokenFor(customer)}`;
  const stillPending = await http
    .get(`${collectionPath}/${created.id}`)
    .set('Authorization', bearerBeforeExpiry);
  expect(stillPending.status).toBe(200);
  expect(redemptionResponseSchema.parse(stillPending.body).status).toBe('pending');

  const cancelWhileRewardInactive = await http
    .post(`${collectionPath}/${created.id}/cancel`)
    .set('Authorization', bearerBeforeExpiry);
  expect(cancelWhileRewardInactive.status).toBe(200);
  expect(redemptionResponseSchema.parse(cancelWhileRewardInactive.body).status).toBe('cancelled');

  // Auditoría sin exponer el código de 6 dígitos (requested + cancelled).
  expect(logger.info).toHaveBeenCalledTimes(2);
  expect(logger.info.mock.calls[0]?.[0]).toMatchObject({ event: 'redemption.requested' });
  expect(logger.info.mock.calls[1]?.[0]).toMatchObject({ event: 'redemption.cancelled' });
  expect(JSON.stringify(logger.info.mock.calls)).not.toContain(created.code);
});

it('rn07 rechaza un segundo pendiente en el mismo comercio, permite otro comercio y vence expirados en la misma transacción', async () => {
  const customer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchantA = await createMerchant(db, { name: 'Comercio A' });
  const merchantB = await createMerchant(db, { name: 'Comercio B' });
  const rewardA = await createRewardFixture(merchantA.id, { stampCost: 2 });
  const rewardB = await createRewardFixture(merchantB.id, { stampCost: 2 });
  await grantStamps(customer.id, merchantA.id, staff.id, 4);
  await grantStamps(customer.id, merchantB.id, staff.id, 2);
  const bearer = `Bearer ${await tokenFor(customer)}`;

  const first = await http.post(collectionPath).set('Authorization', bearer).send({
    rewardId: rewardA.id,
  });
  expect(first.status).toBe(201);
  const firstId = redemptionResponseSchema.parse(first.body).id;

  // 1 ms antes de vencer, el segundo pendiente en el mismo comercio todavía se rechaza → 409.
  currentNow = new Date('2026-01-10T15:14:59.999Z');
  const bearerBeforeExpiry = `Bearer ${await tokenFor(customer)}`;
  const duplicate = await http.post(collectionPath).set('Authorization', bearerBeforeExpiry).send({
    rewardId: rewardA.id,
  });
  expectProblem(duplicate, 409, 'pending_redemption_exists');

  // Otro comercio sí permite tener su propio pendiente.
  const otherMerchant = await http
    .post(collectionPath)
    .set('Authorization', bearerBeforeExpiry)
    .send({ rewardId: rewardB.id });
  expect(otherMerchant.status).toBe(201);

  // Al pasar los 15 minutos, el pendiente vencido sin marcar se vence al pedir uno nuevo y no bloquea.
  currentNow = new Date('2026-01-10T15:15:00.000Z');
  const freshBearer = `Bearer ${await tokenFor(customer)}`;
  const next = await http.post(collectionPath).set('Authorization', freshBearer).send({
    rewardId: rewardA.id,
  });
  expect(next.status).toBe(201);
  const nextRedemption = redemptionResponseSchema.parse(next.body);
  expect(nextRedemption.id).not.toBe(firstId);

  const [previousRow] = await db.select().from(redemptions).where(eq(redemptions.id, firstId));
  expect(previousRow?.status).toBe('expired');
});

it('rn07 aplica el vencimiento al leer, aísla por cliente (BOLA), filtra y pagina con desempate por id DESC', async () => {
  const customer = await createVerifiedUser();
  const otherCustomer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchantA = await createMerchant(db, { name: 'Cafetería Sur' });
  const merchantB = await createMerchant(db, { name: 'Cafetería Norte' });
  const rewardA = await createRewardFixture(merchantA.id, { stampCost: 1 });
  const rewardB = await createRewardFixture(merchantB.id, { stampCost: 1 });
  await grantStamps(customer.id, merchantA.id, staff.id, 3);
  await grantStamps(customer.id, merchantB.id, staff.id, 2);
  await grantStamps(otherCustomer.id, merchantA.id, staff.id, 1);

  // Canje de otro cliente en el mismo comercio (nunca debe aparecer en el listado de `customer`).
  const otherOwn = await http
    .post(collectionPath)
    .set('Authorization', `Bearer ${await tokenFor(otherCustomer)}`)
    .send({ rewardId: rewardA.id });
  expect(otherOwn.status).toBe(201);

  const bearer = `Bearer ${await tokenFor(customer)}`;
  const first = await http.post(collectionPath).set('Authorization', bearer).send({
    rewardId: rewardA.id,
  });
  expect(first.status).toBe(201);
  const firstId = redemptionResponseSchema.parse(first.body).id;

  // Pasan 15 minutos: GET detalle persiste `expired` al leer.
  currentNow = new Date('2026-01-10T15:15:00.000Z');
  const bearerAfter15 = `Bearer ${await tokenFor(customer)}`;
  const expiredDetail = await http
    .get(`${collectionPath}/${firstId}`)
    .set('Authorization', bearerAfter15);
  expect(expiredDetail.status).toBe(200);
  expect(redemptionResponseSchema.parse(expiredDetail.body).status).toBe('expired');
  const [storedExpired] = await db.select().from(redemptions).where(eq(redemptions.id, firstId));
  expect(storedExpired?.status).toBe('expired');

  // Creamos un segundo canje en merchantA que se vencerá al leer el listado.
  const second = await http.post(collectionPath).set('Authorization', bearerAfter15).send({
    rewardId: rewardA.id,
  });
  expect(second.status).toBe(201);
  const secondId = redemptionResponseSchema.parse(second.body).id;

  // Sembramos canjes en otros estados y con createdAt empatado para probar filtros y desempate keyset.
  const tiedAt = new Date('2026-01-10T15:10:00.000Z');
  const tiedIdLow = '00000000-0000-4000-8000-000000000101';
  const tiedIdHigh = '00000000-0000-4000-8000-000000000202';
  await db.insert(redemptions).values([
    {
      id: tiedIdLow,
      customerId: customer.id,
      merchantId: merchantA.id,
      rewardId: rewardA.id,
      stampCost: 1,
      code: '111001',
      status: 'expired',
      createdAt: tiedAt,
      expiresAt: new Date('2026-01-10T15:25:00.000Z'),
    },
    {
      id: tiedIdHigh,
      customerId: customer.id,
      merchantId: merchantA.id,
      rewardId: rewardA.id,
      stampCost: 1,
      code: '111002',
      status: 'expired',
      createdAt: tiedAt,
      expiresAt: new Date('2026-01-10T15:25:00.000Z'),
    },
    {
      customerId: customer.id,
      merchantId: merchantA.id,
      rewardId: rewardA.id,
      stampCost: 1,
      code: '111003',
      status: 'cancelled',
      createdAt: new Date('2026-01-10T15:20:00.000Z'),
      expiresAt: new Date('2026-01-10T15:35:00.000Z'),
      cancelledAt: new Date('2026-01-10T15:21:00.000Z'),
    },
    {
      customerId: customer.id,
      merchantId: merchantB.id,
      rewardId: rewardB.id,
      stampCost: 1,
      code: '222001',
      status: 'delivered',
      createdAt: new Date('2026-01-10T15:22:00.000Z'),
      expiresAt: new Date('2026-01-10T15:37:00.000Z'),
      deliveredBy: staff.id,
      deliveredAt: new Date('2026-01-10T15:23:00.000Z'),
    },
  ]);

  // A las 15:35:00Z `secondId` vence al leer; un pendiente en merchantB creado a las 15:30 sigue vigente.
  currentNow = new Date('2026-01-10T15:30:00.000Z');
  const pendingInB = await http
    .post(collectionPath)
    .set('Authorization', `Bearer ${await tokenFor(customer)}`)
    .send({ rewardId: rewardB.id });
  expect(pendingInB.status).toBe(201);
  const pendingInBId = redemptionResponseSchema.parse(pendingInB.body).id;

  currentNow = new Date('2026-01-10T15:35:00.000Z');
  const bearerAfter35 = `Bearer ${await tokenFor(customer)}`;

  // Filtrar status=pending excluye `secondId` (vencido al leer) y el del otro cliente; solo trae `pendingInBId`.
  const pendingOnly = await http
    .get(collectionPath)
    .query({ status: 'pending' })
    .set('Authorization', bearerAfter35);
  expect(pendingOnly.status).toBe(200);
  expect(pendingOnly.headers['cache-control']).toBe('no-store');
  expect(
    customerRedemptionsListResponseSchema.parse(pendingOnly.body).items.map((i) => i.id),
  ).toEqual([pendingInBId]);

  // Paginación sobre merchantA + status=expired: orden `secondId` (15:15) → `tiedIdHigh` (15:10) → `tiedIdLow` (15:10) → `firstId` (15:00).
  const collected: string[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page += 1) {
    const res = await http
      .get(collectionPath)
      .query({
        merchantId: merchantA.id,
        status: 'expired',
        limit: 2,
        ...(cursor ? { cursor } : {}),
      })
      .set('Authorization', bearerAfter35);
    expect(res.status).toBe(200);
    const parsed = customerRedemptionsListResponseSchema.parse(res.body);
    collected.push(...parsed.items.map((item) => item.id));
    if (!parsed.nextCursor) break;
    cursor = parsed.nextCursor;
  }
  expect(collected).toEqual([secondId, tiedIdHigh, tiedIdLow, firstId]);
});

it('rn07 permite cancelar un pendiente sin descontar sellos y persiste expired al cancelar uno ya vencido', async () => {
  const customer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchant = await createMerchant(db);
  const reward = await createRewardFixture(merchant.id, { stampCost: 2 });
  await grantStamps(customer.id, merchant.id, staff.id, 2);
  const bearer = `Bearer ${await tokenFor(customer)}`;

  const created = redemptionResponseSchema.parse(
    (await http.post(collectionPath).set('Authorization', bearer).send({ rewardId: reward.id }))
      .body,
  );

  currentNow = new Date('2026-01-10T15:05:00.000Z');
  const cancelled = await http
    .post(`${collectionPath}/${created.id}/cancel`)
    .set('Authorization', bearer);
  expect(cancelled.status).toBe(200);
  expect(redemptionResponseSchema.parse(cancelled.body)).toMatchObject({
    id: created.id,
    status: 'cancelled',
    cancelledAt: '2026-01-10T15:05:00.000Z',
  });
  expect(logger.info).toHaveBeenLastCalledWith(
    {
      event: 'redemption.cancelled',
      redemptionId: created.id,
      merchantId: merchant.id,
      customerId: customer.id,
    },
    expect.any(String),
  );

  // Los sellos siguen intactos (2 filas con redemption_id NULL).
  const remaining = await db.select().from(stamps).where(eq(stamps.customerId, customer.id));
  expect(remaining).toHaveLength(2);
  expect(remaining.every((stamp) => stamp.redemptionId === null)).toBe(true);

  // Cancelar de nuevo uno ya cancelado → 409.
  const secondCancel = await http
    .post(`${collectionPath}/${created.id}/cancel`)
    .set('Authorization', bearer);
  expectProblem(secondCancel, 409, 'redemption_already_cancelled');

  // Nuevo canje que se deja vencer y se intenta cancelar → confirma `expired` en DB y responde 409.
  const second = redemptionResponseSchema.parse(
    (await http.post(collectionPath).set('Authorization', bearer).send({ rewardId: reward.id }))
      .body,
  );
  currentNow = new Date('2026-01-10T15:21:00.000Z');
  const bearerAfter21 = `Bearer ${await tokenFor(customer)}`;
  const expiredCancel = await http
    .post(`${collectionPath}/${second.id}/cancel`)
    .set('Authorization', bearerAfter21);
  expectProblem(expiredCancel, 409, 'redemption_expired');
  const [stored] = await db.select().from(redemptions).where(eq(redemptions.id, second.id));
  expect(stored?.status).toBe('expired');

  // Cancelar un canje ya entregado → 409.
  const [delivered] = await db
    .insert(redemptions)
    .values({
      customerId: customer.id,
      merchantId: merchant.id,
      rewardId: reward.id,
      stampCost: 2,
      code: '777888',
      status: 'delivered',
      createdAt: currentNow,
      expiresAt: new Date('2026-01-10T15:36:00.000Z'),
      deliveredBy: staff.id,
      deliveredAt: currentNow,
    })
    .returning();
  const cancelDelivered = await http
    .post(`${collectionPath}/${delivered!.id}/cancel`)
    .set('Authorization', bearerAfter21);
  expectProblem(cancelDelivered, 409, 'redemption_already_delivered');
});

it('rn06 y rn25 rechaza por saldo insuficiente excluyendo sellos vencidos, anulados y ya canjeados', async () => {
  const customer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchant = await createMerchant(db);
  const reward = await createRewardFixture(merchant.id, { stampCost: 2 });

  // 1 sello válido + 1 vencido + 1 anulado + 1 ya consumido → saldo real = 1 (< 2).
  await grantStamps(customer.id, merchant.id, staff.id, 1, { dayOffset: 1 });
  await grantStamps(customer.id, merchant.id, staff.id, 1, {
    dayOffset: 2,
    expiresAt: baseNow,
  });
  await grantStamps(customer.id, merchant.id, staff.id, 1, { dayOffset: 3, voided: true });
  const [usedStamp] = await grantStamps(customer.id, merchant.id, staff.id, 1, { dayOffset: 4 });
  const [delivered] = await db
    .insert(redemptions)
    .values({
      customerId: customer.id,
      merchantId: merchant.id,
      rewardId: reward.id,
      stampCost: 1,
      code: '000111',
      status: 'delivered',
      createdAt: baseNow,
      expiresAt: new Date('2026-01-10T15:15:00.000Z'),
      deliveredBy: staff.id,
      deliveredAt: baseNow,
    })
    .returning();
  await db.update(stamps).set({ redemptionId: delivered!.id }).where(eq(stamps.id, usedStamp!.id));

  const response = await http
    .post(collectionPath)
    .set('Authorization', `Bearer ${await tokenFor(customer)}`)
    .send({ rewardId: reward.id });

  expectProblem(response, 409, 'insufficient_stamps');
});

it('rn08, rn22, rn24, rn26, rn27, validación HTTP y BOLA aplican permisos, 400/401/403/404 y problem+json', async () => {
  const customer = await createVerifiedUser();
  const otherCustomer = await createVerifiedUser();
  const unverified = await createUser(db, { emailVerifiedAt: null });
  const admin = await createVerifiedUser({ role: 'admin' });
  const staff = await createVerifiedUser();
  const owner = await createVerifiedUser();

  const activeMerchant = await createMerchant(db, { name: 'Activo' });
  const otherMerchant = await createMerchant(db, { name: 'Otro activo' });
  const inactiveMerchant = await createMerchant(db, { name: 'Desactivado', active: false });
  const activeMenuItem = await createMenuItem(db, activeMerchant.id);
  const activeReward = await createRewardFixture(activeMerchant.id, {
    stampCost: 1,
    menuItemId: activeMenuItem.id,
  });
  const inactiveReward = await createRewardFixture(activeMerchant.id, {
    stampCost: 1,
    active: false,
    menuItemId: activeMenuItem.id,
  });
  const otherMerchantReward = await createRewardFixture(otherMerchant.id, { stampCost: 1 });
  const rewardInInactiveMerchant = await createRewardFixture(inactiveMerchant.id, { stampCost: 1 });

  await grantStamps(customer.id, activeMerchant.id, staff.id, 2);
  await grantStamps(customer.id, inactiveMerchant.id, staff.id, 2);
  await grantStamps(staff.id, activeMerchant.id, customer.id, 2);
  await grantStamps(staff.id, otherMerchant.id, customer.id, 2);
  await grantStamps(owner.id, activeMerchant.id, customer.id, 2);

  await db.insert(merchantMembers).values([
    { merchantId: activeMerchant.id, userId: staff.id, role: 'staff' },
    { merchantId: activeMerchant.id, userId: owner.id, role: 'owner' },
  ]);

  // Canje propio del cliente sin verificar para probar GET 200 y cancel 403.
  const [unverifiedRedemption] = await db
    .insert(redemptions)
    .values({
      customerId: unverified.id,
      merchantId: activeMerchant.id,
      rewardId: activeReward.id,
      stampCost: 1,
      code: '333444',
      status: 'pending',
      createdAt: baseNow,
      expiresAt: new Date('2026-01-10T15:15:00.000Z'),
    })
    .returning();

  // Sin sesión → 401 en los 4 endpoints.
  expectProblem(
    await http.post(collectionPath).send({ rewardId: activeReward.id }),
    401,
    'unauthenticated',
  );
  expectProblem(await http.get(collectionPath), 401, 'unauthenticated');
  expectProblem(
    await http.get(`${collectionPath}/${unverifiedRedemption!.id}`),
    401,
    'unauthenticated',
  );
  expectProblem(
    await http.post(`${collectionPath}/${unverifiedRedemption!.id}/cancel`),
    401,
    'unauthenticated',
  );

  // Admin → 403 en los 4 endpoints (RN-27).
  const adminBearer = `Bearer ${await tokenFor(admin)}`;
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', adminBearer)
      .send({ rewardId: activeReward.id }),
    403,
    'forbidden',
  );
  expectProblem(await http.get(collectionPath).set('Authorization', adminBearer), 403, 'forbidden');
  expectProblem(
    await http
      .get(`${collectionPath}/${unverifiedRedemption!.id}`)
      .set('Authorization', adminBearer),
    403,
    'forbidden',
  );
  expectProblem(
    await http
      .post(`${collectionPath}/${unverifiedRedemption!.id}/cancel`)
      .set('Authorization', adminBearer),
    403,
    'forbidden',
  );

  // Cliente sin verificar: 403 al pedir o cancelar, 200 al leer lista y detalle (RN-22, docs/roles.md).
  const unverifiedBearer = `Bearer ${await tokenFor(unverified)}`;
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', unverifiedBearer)
      .send({ rewardId: activeReward.id }),
    403,
    'forbidden',
  );
  expectProblem(
    await http
      .post(`${collectionPath}/${unverifiedRedemption!.id}/cancel`)
      .set('Authorization', unverifiedBearer),
    403,
    'forbidden',
  );
  expect((await http.get(collectionPath).set('Authorization', unverifiedBearer)).status).toBe(200);
  expect(
    (
      await http
        .get(`${collectionPath}/${unverifiedRedemption!.id}`)
        .set('Authorization', unverifiedBearer)
    ).status,
  ).toBe(200);

  // Validación 400 en los 4 endpoints (y no quema cuota RNF-08).
  const customerBearer = `Bearer ${await tokenFor(customer)}`;
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', customerBearer)
      .send({ rewardId: 'no-uuid' }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(collectionPath)
      .query({ extra: '1' })
      .set('Authorization', customerBearer)
      .send({ rewardId: activeReward.id }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', customerBearer)
      .set('Idempotency-Key', 'corta')
      .send({ rewardId: activeReward.id }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http.get(collectionPath).query({ limit: 51 }).set('Authorization', customerBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .get(collectionPath)
      .query({ cursor: 'cursor-invalido' })
      .set('Authorization', customerBearer),
    400,
    'invalid_cursor',
  );
  expectProblem(
    await http.get(`${collectionPath}/no-es-uuid`).set('Authorization', customerBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .get(`${collectionPath}/${missingId}`)
      .query({ extra: '1' })
      .set('Authorization', customerBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http.post(`${collectionPath}/no-es-uuid/cancel`).set('Authorization', customerBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(`${collectionPath}/${missingId}/cancel`)
      .query({ extra: '1' })
      .set('Authorization', customerBearer),
    400,
    'validation_failed',
  );

  // RN-08: ni staff ni owner pueden canjear en su comercio, pero staff sí en otro comercio.
  const staffBearer = `Bearer ${await tokenFor(staff)}`;
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', staffBearer)
      .send({ rewardId: activeReward.id }),
    403,
    'member_cannot_redeem',
  );
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', `Bearer ${await tokenFor(owner)}`)
      .send({ rewardId: activeReward.id }),
    403,
    'member_cannot_redeem',
  );
  const staffOtherMerchant = await http
    .post(collectionPath)
    .set('Authorization', staffBearer)
    .send({ rewardId: otherMerchantReward.id });
  expect(staffOtherMerchant.status).toBe(201);
  const staffOtherId = redemptionResponseSchema.parse(staffOtherMerchant.body).id;
  expect(
    (await http.post(`${collectionPath}/${staffOtherId}/cancel`).set('Authorization', staffBearer))
      .status,
  ).toBe(200);

  // Comercio desactivado (RN-24), recompensa inactiva (RN-26) y recursos inexistentes (404).
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', customerBearer)
      .send({ rewardId: rewardInInactiveMerchant.id }),
    409,
    'merchant_inactive',
  );
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', customerBearer)
      .send({ rewardId: inactiveReward.id }),
    409,
    'reward_inactive',
  );
  expectProblem(
    await http
      .post(collectionPath)
      .set('Authorization', customerBearer)
      .send({ rewardId: missingId }),
    404,
    'not_found',
  );
  expectProblem(
    await http.get(`${collectionPath}/${missingId}`).set('Authorization', customerBearer),
    404,
    'not_found',
  );
  expectProblem(
    await http.post(`${collectionPath}/${missingId}/cancel`).set('Authorization', customerBearer),
    404,
    'not_found',
  );

  // BOLA: otro cliente no puede ver ni cancelar un canje ajeno (404), ni alterarlo al leer.
  const own = redemptionResponseSchema.parse(
    (
      await http
        .post(collectionPath)
        .set('Authorization', customerBearer)
        .send({ rewardId: activeReward.id })
    ).body,
  );
  const otherBearer = `Bearer ${await tokenFor(otherCustomer)}`;
  expectProblem(
    await http.get(`${collectionPath}/${own.id}`).set('Authorization', otherBearer),
    404,
    'not_found',
  );
  expectProblem(
    await http.post(`${collectionPath}/${own.id}/cancel`).set('Authorization', otherBearer),
    404,
    'not_found',
  );
});

it('rn07 resuelve concurrencia real en pedido duplicado, idempotencia (mismo y distinto comercio) y cancelación simultánea', async () => {
  const customer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchantA = await createMerchant(db, { name: 'Concurrencia A' });
  const merchantB = await createMerchant(db, { name: 'Concurrencia B' });
  const menuItemA = await createMenuItem(db, merchantA.id);
  const rewardA1 = await createRewardFixture(merchantA.id, {
    name: 'Café',
    stampCost: 1,
    menuItemId: menuItemA.id,
  });
  const rewardA2 = await createRewardFixture(merchantA.id, {
    name: 'Medialuna',
    stampCost: 1,
    menuItemId: menuItemA.id,
  });
  const rewardB = await createRewardFixture(merchantB.id, { name: 'Té', stampCost: 1 });
  await grantStamps(customer.id, merchantA.id, staff.id, 5);
  await grantStamps(customer.id, merchantB.id, staff.id, 5);
  const bearer = `Bearer ${await tokenFor(customer)}`;

  // 1) Dos POST simultáneos sin clave en el mismo comercio → [201, 409 pending_redemption_exists] y 1 sola fila.
  const [dup1, dup2] = await Promise.all([
    http.post(collectionPath).set('Authorization', bearer).send({ rewardId: rewardA1.id }),
    http.post(collectionPath).set('Authorization', bearer).send({ rewardId: rewardA1.id }),
  ]);
  const dupStatuses = [dup1.status, dup2.status].sort((a, b) => a - b);
  expect(dupStatuses).toEqual([201, 409]);
  const dupConflict = dup1.status === 409 ? dup1 : dup2;
  expectProblem(dupConflict, 409, 'pending_redemption_exists');
  const dupWinner = redemptionResponseSchema.parse((dup1.status === 201 ? dup1 : dup2).body);
  expect(
    await db.select().from(redemptions).where(eq(redemptions.customerId, customer.id)),
  ).toHaveLength(1);
  expect(logger.info).toHaveBeenCalledTimes(1);

  // 2) Dos POST .../cancel simultáneos sobre ese pendiente → [200, 409 redemption_already_cancelled] y 1 log.
  logger.info.mockClear();
  const [cancel1, cancel2] = await Promise.all([
    http.post(`${collectionPath}/${dupWinner.id}/cancel`).set('Authorization', bearer),
    http.post(`${collectionPath}/${dupWinner.id}/cancel`).set('Authorization', bearer),
  ]);
  expect([cancel1.status, cancel2.status].sort((a, b) => a - b)).toEqual([200, 409]);
  expectProblem(cancel1.status === 409 ? cancel1 : cancel2, 409, 'redemption_already_cancelled');
  expect(logger.info).toHaveBeenCalledTimes(1);

  // Reiniciamos cuota para los escenarios concurrentes de Idempotency-Key.
  rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
  logger.info.mockClear();

  // 3) Dos POST simultáneos con la misma Idempotency-Key y mismo rewardId → [201, 201] idénticos y 1 fila nueva.
  const [idem1, idem2] = await Promise.all([
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-replay-0001')
      .send({ rewardId: rewardA1.id }),
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-replay-0001')
      .send({ rewardId: rewardA1.id }),
  ]);
  expect([idem1.status, idem2.status]).toEqual([201, 201]);
  const idemBody1 = redemptionResponseSchema.parse(idem1.body);
  expect(redemptionResponseSchema.parse(idem2.body)).toEqual(idemBody1);
  expect(logger.info).toHaveBeenCalledTimes(1);
  expect(await db.select().from(idempotencyKeys)).toHaveLength(1);
  expect(
    (await http.post(`${collectionPath}/${idemBody1.id}/cancel`).set('Authorization', bearer))
      .status,
  ).toBe(200);

  // 4) Dos POST simultáneos con misma Idempotency-Key y distinto rewardId en el mismo comercio → [201, 422].
  const [sameM1, sameM2] = await Promise.all([
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-same-m-0002')
      .send({ rewardId: rewardA1.id }),
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-same-m-0002')
      .send({ rewardId: rewardA2.id }),
  ]);
  expect([sameM1.status, sameM2.status].sort((a, b) => a - b)).toEqual([201, 422]);
  expectProblem(sameM1.status === 422 ? sameM1 : sameM2, 422, 'idempotency_conflict');
  const sameMWinner = redemptionResponseSchema.parse(
    (sameM1.status === 201 ? sameM1 : sameM2).body,
  );
  expect(
    (await http.post(`${collectionPath}/${sameMWinner.id}/cancel`).set('Authorization', bearer))
      .status,
  ).toBe(200);

  // 5) Dos POST simultáneos con misma Idempotency-Key hacia comercios DISTINTOS → [201, 422] (sin 500).
  rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
  const beforeCrossCount = (
    await db.select().from(redemptions).where(eq(redemptions.customerId, customer.id))
  ).length;
  const [cross1, cross2] = await Promise.all([
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-cross-m-0003')
      .send({ rewardId: rewardA1.id }),
    http
      .post(collectionPath)
      .set('Authorization', bearer)
      .set('Idempotency-Key', 'conc-cross-m-0003')
      .send({ rewardId: rewardB.id }),
  ]);
  expect([cross1.status, cross2.status].sort((a, b) => a - b)).toEqual([201, 422]);
  expectProblem(cross1.status === 422 ? cross1 : cross2, 422, 'idempotency_conflict');
  expect(
    await db.select().from(redemptions).where(eq(redemptions.customerId, customer.id)),
  ).toHaveLength(beforeCrossCount + 1);
});

it('rnf08 aplica límite de 5 pedidos por hora, recupera cuota a la hora y aísla/vence Idempotency-Key a las 24 h', async () => {
  const customer = await createVerifiedUser();
  const otherCustomer = await createVerifiedUser();
  const staff = await createVerifiedUser();
  const merchant = await createMerchant(db);
  const menuItem = await createMenuItem(db, merchant.id);
  const rewardA = await createRewardFixture(merchant.id, {
    name: 'Café',
    stampCost: 1,
    menuItemId: menuItem.id,
  });
  const rewardB = await createRewardFixture(merchant.id, {
    name: 'Té',
    stampCost: 1,
    menuItemId: menuItem.id,
  });
  await grantStamps(customer.id, merchant.id, staff.id, 5);
  await grantStamps(otherCustomer.id, merchant.id, staff.id, 2);
  const bearer = `Bearer ${await tokenFor(customer)}`;

  // 1) Primer pedido con Idempotency-Key.
  const first = await http
    .post(collectionPath)
    .set('Authorization', bearer)
    .set('Idempotency-Key', 'canje-key-0001')
    .send({ rewardId: rewardA.id });
  expect(first.status).toBe(201);
  const firstBody = redemptionResponseSchema.parse(first.body);

  // Otro cliente puede usar la misma Idempotency-Key con otro rewardId sin conflicto ni replay ajeno.
  const otherWithSameKey = await http
    .post(collectionPath)
    .set('Authorization', `Bearer ${await tokenFor(otherCustomer)}`)
    .set('Idempotency-Key', 'canje-key-0001')
    .send({ rewardId: rewardB.id });
  expect(otherWithSameKey.status).toBe(201);
  expect(redemptionResponseSchema.parse(otherWithSameKey.body).id).not.toBe(firstBody.id);

  // 2) Reintento con misma clave y mismo rewardId → misma respuesta sin duplicar canje.
  const replay = await http
    .post(collectionPath)
    .set('Authorization', bearer)
    .set('Idempotency-Key', 'canje-key-0001')
    .send({ rewardId: rewardA.id });
  expect(replay.status).toBe(201);
  expect(redemptionResponseSchema.parse(replay.body)).toEqual(firstBody);

  // 3) Misma clave con distinto rewardId → 422 idempotency_conflict.
  const conflict = await http
    .post(collectionPath)
    .set('Authorization', bearer)
    .set('Idempotency-Key', 'canje-key-0001')
    .send({ rewardId: rewardB.id });
  expectProblem(conflict, 422, 'idempotency_conflict');

  // Cancelamos y consumimos los 2 pedidos restantes de la cuota de 5/hora (van 3 consumidos).
  expect(
    (await http.post(`${collectionPath}/${firstBody.id}/cancel`).set('Authorization', bearer))
      .status,
  ).toBe(200);
  const fourth = await http.post(collectionPath).set('Authorization', bearer).send({
    rewardId: rewardA.id,
  });
  expect(fourth.status).toBe(201);
  expect(
    (
      await http
        .post(`${collectionPath}/${redemptionResponseSchema.parse(fourth.body).id}/cancel`)
        .set('Authorization', bearer)
    ).status,
  ).toBe(200);
  const fifth = await http.post(collectionPath).set('Authorization', bearer).send({
    rewardId: rewardA.id,
  });
  expect(fifth.status).toBe(201);
  const fifthId = redemptionResponseSchema.parse(fifth.body).id;

  // 6º pedido en la misma hora → 429 con Retry-After.
  const sixth = await http.post(collectionPath).set('Authorization', bearer).send({
    rewardId: rewardA.id,
  });
  expectProblem(sixth, 429, 'rate_limited');
  expect(sixth.headers['retry-after']).toBeDefined();

  // Al avanzar 1 hora se recupera el cupo de 5 pedidos por hora.
  currentNow = new Date('2026-01-10T16:00:00.000Z');
  const bearerAfter1h = `Bearer ${await tokenFor(customer)}`;
  const afterReset = await http.post(collectionPath).set('Authorization', bearerAfter1h).send({
    rewardId: rewardA.id,
  });
  expect(afterReset.status).toBe(201);
  expect(redemptionResponseSchema.parse(afterReset.body).id).not.toBe(fifthId);

  // Tras 24 h, la clave de idempotencia anterior vence y se puede reutilizar con otro rewardId.
  currentNow = new Date('2026-01-11T15:00:00.000Z');
  const bearerAfter24h = `Bearer ${await tokenFor(customer)}`;
  const reusedAfter24h = await http
    .post(collectionPath)
    .set('Authorization', bearerAfter24h)
    .set('Idempotency-Key', 'canje-key-0001')
    .send({ rewardId: rewardB.id });
  expect(reusedAfter24h.status).toBe(201);
  expect(redemptionResponseSchema.parse(reusedAfter24h.body).reward.id).toBe(rewardB.id);
});
