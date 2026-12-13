import {
  cashierPendingRedemptionsResponseSchema,
  cashierRedemptionDeliverResponseSchema,
  cashierRedemptionPreviewResponseSchema,
  redemptionResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import { Router } from 'express';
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
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createCashierRedemptionRepository } from '../../src/modules/redemptions/redemptions-cashier.repository.ts';
import { createCashierRedemptionsRouter } from '../../src/modules/redemptions/redemptions-cashier.routes.ts';
import { createCashierRedemptionService } from '../../src/modules/redemptions/redemptions-cashier.service.ts';
import { createRedemptionRepository } from '../../src/modules/redemptions/redemptions.repository.ts';
import { createCustomerRedemptionsRouter } from '../../src/modules/redemptions/redemptions.routes.ts';
import { createRedemptionService } from '../../src/modules/redemptions/redemptions.service.ts';
import { createVisitReviewFlagRepository } from '../../src/modules/reviews/reviews-visit-flag.repository.ts';
import { createVisitReviewFlagService } from '../../src/modules/reviews/reviews-visit-flag.service.ts';
import { createVisitVoidTransaction } from '../../src/modules/stamps/stamps-void.repository.ts';
import { createVisitVoidRouter } from '../../src/modules/stamps/stamps-void.routes.ts';
import { createVisitVoidService } from '../../src/modules/stamps/stamps-void.service.ts';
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

const merchantRepository = createMerchantRepository(db);
const findMembership = (userId: string, merchantId: string) =>
  merchantRepository.findMembership(userId, merchantId);

let rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
const cashierLogger = { info: vi.fn() };
const customerLogger = { info: vi.fn() };
const voidLogger = { info: vi.fn() };

const cashierService = createCashierRedemptionService({
  repository: createCashierRedemptionRepository(db),
  logger: cashierLogger,
  now: () => currentNow,
});
const customerService = createRedemptionService({
  repository: createRedemptionRepository(db),
  consumeRedemptionRequest: (customerId) => rateLimits.consumeRedemptionRequest(customerId),
  logger: customerLogger,
  now: () => currentNow,
});
const voidService = createVisitVoidService({
  transaction: (run) =>
    db.transaction((tx) =>
      run({
        visits: createVisitVoidTransaction(tx),
        reviews: createVisitReviewFlagService(createVisitReviewFlagRepository(tx)),
      }),
    ),
  logger: voidLogger,
  now: () => currentNow,
});

const merchantsRouter = Router();
merchantsRouter.use(createCashierRedemptionsRouter(cashierService, authenticate, findMembership));
merchantsRouter.use(createVisitVoidRouter(voidService, authenticate, findMembership));

const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: createCustomerRedemptionsRouter(customerService, authenticate),
    merchants: merchantsRouter,
  }),
);

const problem = /application\/problem\+json/;
const verifiedAt = new Date('2026-01-01T00:00:00.000Z');
const pendingPath = (merchantId: string) => `/api/v1/merchants/${merchantId}/redemptions/pending`;
const previewPath = (merchantId: string) => `/api/v1/merchants/${merchantId}/redemptions/preview`;
const deliverPath = (merchantId: string) => `/api/v1/merchants/${merchantId}/redemptions/deliver`;
const customerPath = '/api/v1/me/redemptions';

const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });

const createVerifiedUser = (overrides: Partial<typeof users.$inferInsert> = {}) =>
  createUser(db, { emailVerifiedAt: verifiedAt, ...overrides });

function expectProblem(response: request.Response, status: number, code?: string) {
  expect(response.status).toBe(status);
  expect(response.headers['content-type']).toMatch(problem);
  expect(response.body).toMatchObject({ status, ...(code ? { code } : {}) });
}

async function createRewardFixture(
  merchantId: string,
  options: { name?: string; stampCost?: number; menuItemId?: string } = {},
) {
  const menuItemId = options.menuItemId ?? (await createMenuItem(db, merchantId)).id;
  const [reward] = await db
    .insert(rewards)
    .values({
      merchantId,
      menuItemId,
      name: options.name ?? 'Café con leche',
      stampCost: options.stampCost ?? 2,
      active: true,
    })
    .returning();
  if (!reward) throw new Error('No se pudo crear la recompensa de prueba');
  return reward;
}

async function grantStampWithExpiry(
  customerId: string,
  merchantId: string,
  staffId: string,
  day: number,
  expiresAt: Date,
  options: { createdAt?: Date; voided?: boolean } = {},
) {
  const visit = await createVisit(db, {
    customerId,
    merchantId,
    staffId,
    businessDate: `2026-01-${String(day).padStart(2, '0')}`,
    clock: stampClock,
  });
  if (options.createdAt) {
    await db.update(visits).set({ createdAt: options.createdAt }).where(eq(visits.id, visit.id));
  }
  const stamp = await createStamp(db, visit, stampClock);
  await db
    .update(stamps)
    .set({
      expiresAt,
      ...(options.createdAt ? { createdAt: options.createdAt } : {}),
      ...(options.voided ? { voidedAt: baseNow } : {}),
    })
    .where(eq(stamps.id, stamp.id));
  if (options.voided) {
    await db
      .update(visits)
      .set({ voided: true, voidedAt: baseNow, voidedBy: staffId, voidReason: 'Error de caja' })
      .where(eq(visits.id, visit.id));
  }
  return { visit, stamp };
}

beforeEach(async () => {
  currentNow = new Date(baseNow);
  rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
  cashierLogger.info.mockClear();
  customerLogger.info.mockClear();
  voidLogger.info.mockClear();
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});

afterAll(async () => db.$client.end());

it('rn07 lista pendientes en caja sin código, vence al leer y resuelve preview y errores de código', async () => {
  const staff = await createVerifiedUser({ name: 'Bruno Caja' });
  const customerA = await createVerifiedUser({ name: 'Ana María Pérez' });
  const customerB = await createVerifiedUser({ name: 'Carlos Gómez' });
  const merchantA = await createMerchant(db, { name: 'Cafetería Andén' });
  const merchantB = await createMerchant(db, { name: 'Cafetería Otra' });
  await db.insert(merchantMembers).values([
    { merchantId: merchantA.id, userId: staff.id, role: 'staff' },
    { merchantId: merchantB.id, userId: staff.id, role: 'staff' },
  ]);
  const rewardA = await createRewardFixture(merchantA.id, { stampCost: 1 });
  const rewardB = await createRewardFixture(merchantB.id, { stampCost: 1 });

  await grantStampWithExpiry(
    customerA.id,
    merchantA.id,
    staff.id,
    1,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customerB.id,
    merchantA.id,
    staff.id,
    2,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customerA.id,
    merchantB.id,
    staff.id,
    3,
    new Date('2026-06-01T15:00:00.000Z'),
  );

  // customerA pide a las 15:00 (vence 15:15); customerB pide a las 15:05 (vence 15:20).
  const firstRedemption = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerA)}`)
        .send({ rewardId: rewardA.id })
    ).body,
  );
  const otherMerchantRedemption = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerA)}`)
        .send({ rewardId: rewardB.id })
    ).body,
  );

  currentNow = new Date('2026-01-10T15:05:00.000Z');
  const secondRedemption = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerB)}`)
        .send({ rewardId: rewardA.id })
    ).body,
  );

  // 1 ms antes del vencimiento del primero: ambos figuran en /pending sin exponer `code`.
  currentNow = new Date('2026-01-10T15:14:59.999Z');
  const freshStaffBearer = `Bearer ${await tokenFor(staff)}`;
  const pendingRes = await http
    .get(pendingPath(merchantA.id))
    .set('Authorization', freshStaffBearer);
  expect(pendingRes.status).toBe(200);
  expect(pendingRes.headers['cache-control']).toBe('no-store');
  const pendingBody = cashierPendingRedemptionsResponseSchema.parse(pendingRes.body);
  expect(pendingBody.items.map((item) => item.id)).toEqual([
    firstRedemption.id,
    secondRedemption.id,
  ]);
  expect(pendingBody.items[0]?.customerFirstName).toBe('Ana');
  expect(pendingBody.items[1]?.customerFirstName).toBe('Carlos');
  expect(JSON.stringify(pendingRes.body)).not.toContain(firstRedemption.code);
  expect(JSON.stringify(pendingRes.body)).not.toContain(secondRedemption.code);
  expect(JSON.stringify(pendingRes.body)).not.toContain('Pérez');

  // Preview de código vigente → 200 con nombre de pila y recompensa.
  const previewOk = await http
    .post(previewPath(merchantA.id))
    .set('Authorization', freshStaffBearer)
    .send({ code: firstRedemption.code });
  expect(previewOk.status).toBe(200);
  expect(cashierRedemptionPreviewResponseSchema.parse(previewOk.body)).toMatchObject({
    id: firstRedemption.id,
    code: firstRedemption.code,
    reward: { id: rewardA.id, name: 'Café con leche' },
    stampCost: 1,
    customerFirstName: 'Ana',
  });

  // Código de otro comercio o inexistente → 404 "Código inválido o vencido" en preview y deliver.
  const otherMerchantCode = await http
    .post(previewPath(merchantA.id))
    .set('Authorization', freshStaffBearer)
    .send({ code: otherMerchantRedemption.code });
  expectProblem(otherMerchantCode, 404, 'redemption_code_invalid');
  expect(otherMerchantCode.body).toMatchObject({ title: 'Código inválido o vencido' });

  expectProblem(
    await http
      .post(previewPath(merchantA.id))
      .set('Authorization', freshStaffBearer)
      .send({ code: '000000' }),
    404,
    'redemption_code_invalid',
  );
  expectProblem(
    await http
      .post(deliverPath(merchantA.id))
      .set('Authorization', freshStaffBearer)
      .send({ code: otherMerchantRedemption.code }),
    404,
    'redemption_code_invalid',
  );
  expectProblem(
    await http
      .post(deliverPath(merchantA.id))
      .set('Authorization', freshStaffBearer)
      .send({ code: '000000' }),
    404,
    'redemption_code_invalid',
  );

  // A las 15:15:00Z exactas, llamar DIRECTAMENTE a POST /preview (sin llamar antes a GET /pending)
  // aplica el vencimiento al leer, persiste `expired` en BD y responde 404 "Código inválido o vencido".
  currentNow = new Date('2026-01-10T15:15:00.000Z');
  const bearerAt15 = `Bearer ${await tokenFor(staff)}`;
  expectProblem(
    await http
      .post(previewPath(merchantA.id))
      .set('Authorization', bearerAt15)
      .send({ code: firstRedemption.code }),
    404,
    'redemption_code_invalid',
  );
  const [expiredRow] = await db
    .select()
    .from(redemptions)
    .where(eq(redemptions.id, firstRedemption.id));
  expect(expiredRow?.status).toBe('expired');

  // Entregar un canje que ya está en estado `expired` en BD responde 409 redemption_expired.
  expectProblem(
    await http
      .post(deliverPath(merchantA.id))
      .set('Authorization', bearerAt15)
      .send({ code: firstRedemption.code }),
    409,
    'redemption_expired',
  );

  // En GET /pending ya solo figura `secondRedemption`.
  const pendingAfter15 = await http.get(pendingPath(merchantA.id)).set('Authorization', bearerAt15);
  expect(pendingAfter15.status).toBe(200);
  expect(
    cashierPendingRedemptionsResponseSchema.parse(pendingAfter15.body).items.map((i) => i.id),
  ).toEqual([secondRedemption.id]);

  // Código cancelado tampoco aparece en preview (404 "Código inválido o vencido").
  expect(
    (
      await http
        .post(`${customerPath}/${secondRedemption.id}/cancel`)
        .set('Authorization', `Bearer ${await tokenFor(customerB)}`)
    ).status,
  ).toBe(200);
  expectProblem(
    await http
      .post(previewPath(merchantA.id))
      .set('Authorization', bearerAt15)
      .send({ code: secondRedemption.code }),
    404,
    'redemption_code_invalid',
  );
  // Y al intentar entregar un canje cancelado → 409 redemption_already_cancelled.
  expectProblem(
    await http
      .post(deliverPath(merchantA.id))
      .set('Authorization', bearerAt15)
      .send({ code: secondRedemption.code }),
    409,
    'redemption_already_cancelled',
  );
});

it('rn06, rn07, rn09 y rn25 entregan el canje descontando los N sellos que vencen antes (con desempate por creación) y auditan sin código', async () => {
  const staff = await createVerifiedUser({ name: 'Bruno' });
  const customer = await createVerifiedUser({ name: 'Ana Gómez' });
  const merchant = await createMerchant(db);
  const otherMerchant = await createMerchant(db, { name: 'Otro Local' });
  await db.insert(merchantMembers).values({
    merchantId: merchant.id,
    userId: staff.id,
    role: 'staff',
  });
  const reward = await createRewardFixture(merchant.id, { stampCost: 2 });

  // Sello en OTRO comercio que vence mañana (no debe tocarse).
  const otherMerchantStamp = await grantStampWithExpiry(
    customer.id,
    otherMerchant.id,
    staff.id,
    1,
    new Date('2026-01-11T15:00:00.000Z'),
  );
  // 1 vencido + 1 anulado + 4 válidos:
  // - `latest`: creado antes pero vence después (RN-06 no retroactivo) → queda libre.
  // - `soonest`: creado después pero vence antes → consumido #1.
  // - `tieOlder` y `tieNewer`: empatan `expiresAt`, desempata `createdAt ASC` → `tieOlder` consumido #2, `tieNewer` queda libre.
  const expired = await grantStampWithExpiry(customer.id, merchant.id, staff.id, 1, baseNow);
  const voided = await grantStampWithExpiry(
    customer.id,
    merchant.id,
    staff.id,
    2,
    new Date('2026-02-01T15:00:00.000Z'),
    { voided: true },
  );
  const latest = await grantStampWithExpiry(
    customer.id,
    merchant.id,
    staff.id,
    3,
    new Date('2026-07-01T15:00:00.000Z'),
    { createdAt: new Date('2025-12-01T10:00:00.000Z') },
  );
  const soonest = await grantStampWithExpiry(
    customer.id,
    merchant.id,
    staff.id,
    4,
    new Date('2026-03-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-04T10:00:00.000Z') },
  );
  const tieNewer = await grantStampWithExpiry(
    customer.id,
    merchant.id,
    staff.id,
    5,
    new Date('2026-04-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-05T12:00:00.000Z') },
  );
  const tieOlder = await grantStampWithExpiry(
    customer.id,
    merchant.id,
    staff.id,
    6,
    new Date('2026-04-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-02T09:00:00.000Z') },
  );

  const created = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer)}`)
        .send({ rewardId: reward.id })
    ).body,
  );

  currentNow = new Date('2026-01-10T15:04:00.000Z');
  const staffBearer = `Bearer ${await tokenFor(staff)}`;
  const deliverRes = await http
    .post(deliverPath(merchant.id))
    .set('Authorization', staffBearer)
    .send({ code: created.code });

  expect(deliverRes.status).toBe(200);
  expect(deliverRes.headers['cache-control']).toBe('no-store');
  const delivered = cashierRedemptionDeliverResponseSchema.parse(deliverRes.body);
  expect(delivered).toEqual({
    id: created.id,
    merchantId: merchant.id,
    reward: { id: reward.id, name: 'Café con leche' },
    stampCost: 2,
    customerFirstName: 'Ana',
    status: 'delivered',
    deliveredAt: '2026-01-10T15:04:00.000Z',
    deliveredBy: staff.id,
    consumedStamps: 2,
  });

  // Exactamente `soonest` y `tieOlder` quedaron marcados con `redemptionId`.
  const allStamps = await db.select().from(stamps).where(eq(stamps.customerId, customer.id));
  const byId = new Map(allStamps.map((row) => [row.id, row]));
  expect(byId.get(soonest.stamp.id)?.redemptionId).toBe(created.id);
  expect(byId.get(tieOlder.stamp.id)?.redemptionId).toBe(created.id);
  expect(byId.get(tieNewer.stamp.id)?.redemptionId).toBeNull();
  expect(byId.get(latest.stamp.id)?.redemptionId).toBeNull();
  expect(byId.get(expired.stamp.id)?.redemptionId).toBeNull();
  expect(byId.get(voided.stamp.id)?.redemptionId).toBeNull();
  expect(byId.get(otherMerchantStamp.stamp.id)?.redemptionId).toBeNull();

  // Auditoría `redemption.delivered` sin el código de 6 dígitos.
  expect(cashierLogger.info).toHaveBeenCalledTimes(1);
  expect(cashierLogger.info.mock.calls[0]?.[0]).toEqual({
    event: 'redemption.delivered',
    redemptionId: created.id,
    merchantId: merchant.id,
    customerId: customer.id,
    rewardId: reward.id,
    staffId: staff.id,
    stampCost: 2,
  });
  expect(JSON.stringify(cashierLogger.info.mock.calls)).not.toContain(created.code);

  // Segundo intento de entrega del mismo código → 409 redemption_already_delivered.
  expectProblem(
    await http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffBearer)
      .send({ code: created.code }),
    409,
    'redemption_already_delivered',
  );
  // Preview del código ya entregado → 404 redemption_code_invalid.
  expectProblem(
    await http
      .post(previewPath(merchant.id))
      .set('Authorization', staffBearer)
      .send({ code: created.code }),
    404,
    'redemption_code_invalid',
  );
});

it('rn06, rn07 y rn25 sin saldo al entregar (sello vencido o visita anulada) y vencimiento exacto confirman expired y responden 409', async () => {
  const owner = await createVerifiedUser({ name: 'Dueña' });
  const customerA = await createVerifiedUser({ name: 'Ana' });
  const customerB = await createVerifiedUser({ name: 'Lucía' });
  const customerC = await createVerifiedUser({ name: 'Sofía' });
  const merchant = await createMerchant(db);
  await db.insert(merchantMembers).values({
    merchantId: merchant.id,
    userId: owner.id,
    role: 'owner',
  });
  const reward = await createRewardFixture(merchant.id, { stampCost: 2 });

  // Caso 1: customerA tiene 2 sellos, uno vence a las 15:05 → al entregar a las 15:05 ya no alcanza el saldo.
  await grantStampWithExpiry(
    customerA.id,
    merchant.id,
    owner.id,
    1,
    new Date('2026-01-10T15:05:00.000Z'),
  );
  await grantStampWithExpiry(
    customerA.id,
    merchant.id,
    owner.id,
    2,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  const redemptionA = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerA)}`)
        .send({ rewardId: reward.id })
    ).body,
  );

  currentNow = new Date('2026-01-10T15:05:00.000Z');
  const ownerBearer = `Bearer ${await tokenFor(owner)}`;
  const noBalance = await http
    .post(deliverPath(merchant.id))
    .set('Authorization', ownerBearer)
    .send({ code: redemptionA.code });
  expectProblem(noBalance, 409, 'insufficient_stamps');

  // El cambio a `expired` quedó confirmado en la base y no se descontó ningún sello.
  const [storedA] = await db.select().from(redemptions).where(eq(redemptions.id, redemptionA.id));
  expect(storedA?.status).toBe('expired');
  const stampsA = await db.select().from(stamps).where(eq(stamps.customerId, customerA.id));
  expect(stampsA.every((row) => row.redemptionId === null)).toBe(true);
  expect(cashierLogger.info).not.toHaveBeenCalled();

  // Caso 2: customerC pide canje, el dueño anula una visita (RN-25) antes de entregar → confirma expired y responde 409 insufficient_stamps.
  const { visit: voidableVisit } = await grantStampWithExpiry(
    customerC.id,
    merchant.id,
    owner.id,
    5,
    new Date('2026-06-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-10T14:00:00.000Z') },
  );
  await grantStampWithExpiry(
    customerC.id,
    merchant.id,
    owner.id,
    6,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  const redemptionC = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerC)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  expect(
    (
      await http
        .post(`/api/v1/merchants/${merchant.id}/visits/${voidableVisit.id}/void`)
        .set('Authorization', ownerBearer)
        .send({ reason: 'Visita cargada por error' })
    ).status,
  ).toBe(200);
  expectProblem(
    await http
      .post(deliverPath(merchant.id))
      .set('Authorization', ownerBearer)
      .send({ code: redemptionC.code }),
    409,
    'insufficient_stamps',
  );
  const [storedC] = await db.select().from(redemptions).where(eq(redemptions.id, redemptionC.id));
  expect(storedC?.status).toBe('expired');
  expect(cashierLogger.info).not.toHaveBeenCalled();

  // Caso 3: customerB pide canje a las 15:05 (vence 15:20:00.000Z exactas) sin que nadie lo lea → deliver en 15:20:00.000Z confirma expired y responde 409.
  await grantStampWithExpiry(
    customerB.id,
    merchant.id,
    owner.id,
    3,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customerB.id,
    merchant.id,
    owner.id,
    4,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  const redemptionB = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customerB)}`)
        .send({ rewardId: reward.id })
    ).body,
  );

  currentNow = new Date('2026-01-10T15:20:00.000Z');
  const ownerBearerAt20 = `Bearer ${await tokenFor(owner)}`;
  const expiredDeliver = await http
    .post(deliverPath(merchant.id))
    .set('Authorization', ownerBearerAt20)
    .send({ code: redemptionB.code });
  expectProblem(expiredDeliver, 409, 'redemption_expired');
  const [storedB] = await db.select().from(redemptions).where(eq(redemptions.id, redemptionB.id));
  expect(storedB?.status).toBe('expired');
  expect(cashierLogger.info).not.toHaveBeenCalled();
});

it('rn08 rechaza la autoentrega y la entrega a otro miembro del mismo comercio con 403', async () => {
  const owner = await createVerifiedUser({ name: 'Dueño' });
  const staff = await createVerifiedUser({ name: 'Empleado' });
  const merchant = await createMerchant(db);
  await db.insert(merchantMembers).values([
    { merchantId: merchant.id, userId: owner.id, role: 'owner' },
    { merchantId: merchant.id, userId: staff.id, role: 'staff' },
  ]);
  const reward = await createRewardFixture(merchant.id, { stampCost: 1 });
  await grantStampWithExpiry(
    staff.id,
    merchant.id,
    owner.id,
    1,
    new Date('2026-06-01T15:00:00.000Z'),
  );

  // Pendiente previo de alguien que ahora es miembro del comercio (caso cubierto por RN-08 antes de #59).
  const [memberPending] = await db
    .insert(redemptions)
    .values({
      customerId: staff.id,
      merchantId: merchant.id,
      rewardId: reward.id,
      stampCost: 1,
      code: '555666',
      status: 'pending',
      createdAt: baseNow,
      expiresAt: new Date('2026-01-10T15:15:00.000Z'),
    })
    .returning();

  const staffBearer = `Bearer ${await tokenFor(staff)}`;
  const ownerBearer = `Bearer ${await tokenFor(owner)}`;

  // Autoentrega y autopreview → 403 member_cannot_redeem.
  expectProblem(
    await http
      .post(previewPath(merchant.id))
      .set('Authorization', staffBearer)
      .send({ code: memberPending!.code }),
    403,
    'member_cannot_redeem',
  );
  expectProblem(
    await http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffBearer)
      .send({ code: memberPending!.code }),
    403,
    'member_cannot_redeem',
  );

  // Otro miembro tampoco puede entregarle a un miembro del mismo comercio → 403 member_cannot_redeem.
  expectProblem(
    await http
      .post(previewPath(merchant.id))
      .set('Authorization', ownerBearer)
      .send({ code: memberPending!.code }),
    403,
    'member_cannot_redeem',
  );
  expectProblem(
    await http
      .post(deliverPath(merchant.id))
      .set('Authorization', ownerBearer)
      .send({ code: memberPending!.code }),
    403,
    'member_cannot_redeem',
  );

  const [unchanged] = await db
    .select()
    .from(redemptions)
    .where(eq(redemptions.id, memberPending!.id));
  expect(unchanged?.status).toBe('pending');
  expect(cashierLogger.info).not.toHaveBeenCalled();
});

it('rn07, rn09 y rn25 resuelven concurrencia real en doble entrega, entrega vs cancelación, entrega vs anulación e idempotencia', async () => {
  const owner = await createVerifiedUser({ name: 'Dueño' });
  const staffA = await createVerifiedUser({ name: 'Empleado A' });
  const staffB = await createVerifiedUser({ name: 'Empleado B' });
  const customer1 = await createVerifiedUser({ name: 'Cliente 1' });
  const customer2 = await createVerifiedUser({ name: 'Cliente 2' });
  const customer3 = await createVerifiedUser({ name: 'Cliente 3' });
  const customer4 = await createVerifiedUser({ name: 'Cliente 4' });
  const customer5 = await createVerifiedUser({ name: 'Cliente 5' });
  const customer6 = await createVerifiedUser({ name: 'Cliente 6' });
  const merchant = await createMerchant(db);
  await db.insert(merchantMembers).values([
    { merchantId: merchant.id, userId: owner.id, role: 'owner' },
    { merchantId: merchant.id, userId: staffA.id, role: 'staff' },
    { merchantId: merchant.id, userId: staffB.id, role: 'staff' },
  ]);
  const reward = await createRewardFixture(merchant.id, { stampCost: 2 });

  const ownerBearer = `Bearer ${await tokenFor(owner)}`;
  const staffABearer = `Bearer ${await tokenFor(staffA)}`;
  const staffBBearer = `Bearer ${await tokenFor(staffB)}`;

  // 1) Dos empleados entregan el mismo código en paralelo → [200, 409 redemption_already_delivered], 2 sellos consumidos y 1 log.
  cashierLogger.info.mockClear();
  await grantStampWithExpiry(
    customer1.id,
    merchant.id,
    staffA.id,
    1,
    new Date('2026-04-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer1.id,
    merchant.id,
    staffA.id,
    2,
    new Date('2026-05-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer1.id,
    merchant.id,
    staffA.id,
    3,
    new Date('2026-06-01T15:00:00.000Z'),
  );
  const r1 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer1)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  const [del1, del2] = await Promise.all([
    http.post(deliverPath(merchant.id)).set('Authorization', staffABearer).send({ code: r1.code }),
    http.post(deliverPath(merchant.id)).set('Authorization', staffBBearer).send({ code: r1.code }),
  ]);
  expect([del1.status, del2.status].sort((a, b) => a - b)).toEqual([200, 409]);
  expectProblem(del1.status === 409 ? del1 : del2, 409, 'redemption_already_delivered');
  const consumedFor1 = (
    await db.select().from(stamps).where(eq(stamps.customerId, customer1.id))
  ).filter((s) => s.redemptionId !== null);
  expect(consumedFor1).toHaveLength(2);
  expect(cashierLogger.info).toHaveBeenCalledTimes(1);

  // 2) Entrega en caja vs cancelación del cliente en paralelo → exactamente uno gana ([200, 409]).
  cashierLogger.info.mockClear();
  await grantStampWithExpiry(
    customer2.id,
    merchant.id,
    staffA.id,
    4,
    new Date('2026-04-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer2.id,
    merchant.id,
    staffA.id,
    5,
    new Date('2026-05-01T15:00:00.000Z'),
  );
  const customer2Bearer = `Bearer ${await tokenFor(customer2)}`;
  const r2 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', customer2Bearer)
        .send({ rewardId: reward.id })
    ).body,
  );
  const [raceDeliver, raceCancel] = await Promise.all([
    http.post(deliverPath(merchant.id)).set('Authorization', staffABearer).send({ code: r2.code }),
    http.post(`${customerPath}/${r2.id}/cancel`).set('Authorization', customer2Bearer),
  ]);
  expect([raceDeliver.status, raceCancel.status].sort((a, b) => a - b)).toEqual([200, 409]);
  const stamps2 = await db.select().from(stamps).where(eq(stamps.customerId, customer2.id));
  if (raceDeliver.status === 200) {
    expectProblem(raceCancel, 409, 'redemption_already_delivered');
    expect(stamps2.filter((s) => s.redemptionId === r2.id)).toHaveLength(2);
    expect(cashierLogger.info).toHaveBeenCalledTimes(1);
  } else {
    expectProblem(raceDeliver, 409, 'redemption_already_cancelled');
    expect(stamps2.every((s) => s.redemptionId === null)).toBe(true);
    expect(cashierLogger.info).not.toHaveBeenCalled();
  }

  // 3) Entrega en caja vs anulación de visita (RN-25) en paralelo sobre el mismo sello → sin deadlock y consistencia total.
  cashierLogger.info.mockClear();
  const { visit: recentVisit, stamp: recentStamp } = await grantStampWithExpiry(
    customer3.id,
    merchant.id,
    staffA.id,
    6,
    new Date('2026-04-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-10T14:00:00.000Z') },
  );
  await grantStampWithExpiry(
    customer3.id,
    merchant.id,
    staffA.id,
    7,
    new Date('2026-05-01T15:00:00.000Z'),
    { createdAt: new Date('2026-01-09T14:00:00.000Z') },
  );
  const r3 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer3)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  const [deliverVsVoid, voidVsDeliver] = await Promise.all([
    http.post(deliverPath(merchant.id)).set('Authorization', staffABearer).send({ code: r3.code }),
    http
      .post(`/api/v1/merchants/${merchant.id}/visits/${recentVisit.id}/void`)
      .set('Authorization', ownerBearer)
      .send({ reason: 'Error de prueba concurrente' }),
  ]);
  expect([deliverVsVoid.status, voidVsDeliver.status].sort((a, b) => a - b)).toEqual([200, 409]);
  const [finalStamp] = await db.select().from(stamps).where(eq(stamps.id, recentStamp.id));
  const [finalR3] = await db.select().from(redemptions).where(eq(redemptions.id, r3.id));
  if (deliverVsVoid.status === 200) {
    expectProblem(voidVsDeliver, 409, 'stamp_already_consumed');
    expect(finalStamp?.redemptionId).toBe(r3.id);
    expect(finalStamp?.voidedAt).toBeNull();
    expect(finalR3?.status).toBe('delivered');
  } else {
    expectProblem(deliverVsVoid, 409, 'insufficient_stamps');
    expect(finalStamp?.voidedAt).not.toBeNull();
    expect(finalStamp?.redemptionId).toBeNull();
    expect(finalR3?.status).toBe('expired');
  }

  // 4) Idempotencia concurrente en deliver: mismo código → [200, 200] idénticos y 1 log.
  await grantStampWithExpiry(
    customer4.id,
    merchant.id,
    staffA.id,
    8,
    new Date('2026-04-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer4.id,
    merchant.id,
    staffA.id,
    9,
    new Date('2026-05-01T15:00:00.000Z'),
  );
  const r4 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer4)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  cashierLogger.info.mockClear();
  const [idem1, idem2] = await Promise.all([
    http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffABearer)
      .set('Idempotency-Key', 'entrega-conc-0001')
      .send({ code: r4.code }),
    http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffABearer)
      .set('Idempotency-Key', 'entrega-conc-0001')
      .send({ code: r4.code }),
  ]);
  expect([idem1.status, idem2.status]).toEqual([200, 200]);
  expect(cashierRedemptionDeliverResponseSchema.parse(idem2.body)).toEqual(
    cashierRedemptionDeliverResponseSchema.parse(idem1.body),
  );
  expect(cashierLogger.info).toHaveBeenCalledTimes(1);
  expect(await db.select().from(idempotencyKeys)).toHaveLength(1);

  // 5) Idempotencia concurrente con DISTINTO código en paralelo (Promise.all) → [200, 422 idempotency_conflict] y 1 solo entregado.
  await grantStampWithExpiry(
    customer5.id,
    merchant.id,
    staffA.id,
    10,
    new Date('2026-04-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer5.id,
    merchant.id,
    staffA.id,
    11,
    new Date('2026-05-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer6.id,
    merchant.id,
    staffA.id,
    12,
    new Date('2026-04-01T15:00:00.000Z'),
  );
  await grantStampWithExpiry(
    customer6.id,
    merchant.id,
    staffA.id,
    13,
    new Date('2026-05-01T15:00:00.000Z'),
  );
  const r5 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer5)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  const r6 = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(customer6)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  cashierLogger.info.mockClear();
  const [diff1, diff2] = await Promise.all([
    http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffABearer)
      .set('Idempotency-Key', 'entrega-conc-0002')
      .send({ code: r5.code }),
    http
      .post(deliverPath(merchant.id))
      .set('Authorization', staffABearer)
      .set('Idempotency-Key', 'entrega-conc-0002')
      .send({ code: r6.code }),
  ]);
  expect([diff1.status, diff2.status].sort((a, b) => a - b)).toEqual([200, 422]);
  expectProblem(diff1.status === 422 ? diff1 : diff2, 422, 'idempotency_conflict');
  expect(cashierLogger.info).toHaveBeenCalledTimes(1);

  // Tras 24 h, la clave de idempotencia anterior vence y se puede reutilizar con otro código.
  const loserCustomer = diff1.status === 200 ? customer6 : customer5;
  currentNow = new Date('2026-01-11T15:00:00.000Z');
  const nextDayRedemption = redemptionResponseSchema.parse(
    (
      await http
        .post(customerPath)
        .set('Authorization', `Bearer ${await tokenFor(loserCustomer)}`)
        .send({ rewardId: reward.id })
    ).body,
  );
  const after24h = await http
    .post(deliverPath(merchant.id))
    .set('Authorization', `Bearer ${await tokenFor(staffA)}`)
    .set('Idempotency-Key', 'entrega-conc-0001')
    .send({ code: nextDayRedemption.code });
  expect(after24h.status).toBe(200);
  expect(cashierRedemptionDeliverResponseSchema.parse(after24h.body).id).toBe(nextDayRedemption.id);
});

it('rn22, rn24, rn27 y validación HTTP aplican 400, 401, 403, 404 y problem+json en las 3 rutas de caja', async () => {
  const owner = await createVerifiedUser({ name: 'Dueño' });
  const staff = await createVerifiedUser({ name: 'Empleado' });
  const unverifiedStaff = await createUser(db, { name: 'Sin Verificar', emailVerifiedAt: null });
  const outsider = await createVerifiedUser({ name: 'Ajeno' });
  const otherMerchantStaff = await createVerifiedUser({ name: 'Otro Local' });
  const admin = await createVerifiedUser({ role: 'admin', name: 'Admin' });

  const activeMerchant = await createMerchant(db, { name: 'Activo' });
  const otherMerchant = await createMerchant(db, { name: 'Otro' });
  const inactiveMerchant = await createMerchant(db, { name: 'Inactivo', active: false });

  await db.insert(merchantMembers).values([
    { merchantId: activeMerchant.id, userId: owner.id, role: 'owner' },
    { merchantId: activeMerchant.id, userId: staff.id, role: 'staff' },
    { merchantId: activeMerchant.id, userId: unverifiedStaff.id, role: 'staff' },
    { merchantId: otherMerchant.id, userId: otherMerchantStaff.id, role: 'staff' },
    { merchantId: inactiveMerchant.id, userId: owner.id, role: 'owner' },
  ]);

  // 401 sin sesión en las 3 rutas.
  expectProblem(await http.get(pendingPath(activeMerchant.id)), 401, 'unauthenticated');
  expectProblem(
    await http.post(previewPath(activeMerchant.id)).send({ code: '123456' }),
    401,
    'unauthenticated',
  );
  expectProblem(
    await http.post(deliverPath(activeMerchant.id)).send({ code: '123456' }),
    401,
    'unauthenticated',
  );

  // 403 para miembro sin email verificado (RN-22) en las 3 rutas.
  const unverifiedBearer = `Bearer ${await tokenFor(unverifiedStaff)}`;
  expectProblem(
    await http.get(pendingPath(activeMerchant.id)).set('Authorization', unverifiedBearer),
    403,
    'forbidden',
  );
  expectProblem(
    await http
      .post(previewPath(activeMerchant.id))
      .set('Authorization', unverifiedBearer)
      .send({ code: '123456' }),
    403,
    'forbidden',
  );
  expectProblem(
    await http
      .post(deliverPath(activeMerchant.id))
      .set('Authorization', unverifiedBearer)
      .send({ code: '123456' }),
    403,
    'forbidden',
  );

  // 404 para admin (RN-27), cliente ajeno, miembro de otro comercio y comercio desactivado (RN-24).
  for (const [user, merchantId] of [
    [admin, activeMerchant.id],
    [outsider, activeMerchant.id],
    [otherMerchantStaff, activeMerchant.id],
    [owner, inactiveMerchant.id],
  ] as const) {
    const bearer = `Bearer ${await tokenFor(user)}`;
    expectProblem(
      await http.get(pendingPath(merchantId)).set('Authorization', bearer),
      404,
      'not_found',
    );
    expectProblem(
      await http
        .post(previewPath(merchantId))
        .set('Authorization', bearer)
        .send({ code: '123456' }),
      404,
      'not_found',
    );
    expectProblem(
      await http
        .post(deliverPath(merchantId))
        .set('Authorization', bearer)
        .send({ code: '123456' }),
      404,
      'not_found',
    );
  }

  // 400 de validación en las 3 rutas.
  const staffBearer = `Bearer ${await tokenFor(staff)}`;
  expectProblem(
    await http.get(pendingPath('no-es-uuid')).set('Authorization', staffBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .get(pendingPath(activeMerchant.id))
      .query({ extra: '1' })
      .set('Authorization', staffBearer),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(previewPath(activeMerchant.id))
      .set('Authorization', staffBearer)
      .send({ code: '123' }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(previewPath(activeMerchant.id))
      .query({ extra: '1' })
      .set('Authorization', staffBearer)
      .send({ code: '123456' }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(deliverPath(activeMerchant.id))
      .set('Authorization', staffBearer)
      .send({ code: 'abcdef' }),
    400,
    'validation_failed',
  );
  expectProblem(
    await http
      .post(deliverPath(activeMerchant.id))
      .set('Authorization', staffBearer)
      .set('Idempotency-Key', 'corta')
      .send({ code: '123456' }),
    400,
    'validation_failed',
  );

  // Tanto `owner` como `staff` verificados pueden operar sobre el comercio activo.
  expect(
    (
      await http
        .get(pendingPath(activeMerchant.id))
        .set('Authorization', `Bearer ${await tokenFor(owner)}`)
    ).status,
  ).toBe(200);
  expect(
    (await http.get(pendingPath(activeMerchant.id)).set('Authorization', staffBearer)).status,
  ).toBe(200);
});
