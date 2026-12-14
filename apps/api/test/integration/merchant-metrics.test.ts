import { randomUUID } from 'node:crypto';
import { merchantMetricsResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantTypes,
  merchants,
  redemptions,
  reviews,
  rewards,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantMetricsRepository } from '../../src/modules/merchants/merchants-metrics.repository.ts';
import { createMerchantMetricsRouter } from '../../src/modules/merchants/merchants-metrics.routes.ts';
import { createMerchantMetricsService } from '../../src/modules/merchants/merchants-metrics.service.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/merchants';
const problem = /application\/problem\+json/;
const VALID_REVIEW_BODY = 'Excelente atención y comida fresca, volvería sin dudarlo. '.repeat(2);

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

const createTestMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

async function createReward(merchantId: string) {
  const item = await createMenuItem(db, merchantId);
  const [reward] = await db
    .insert(rewards)
    .values({
      merchantId,
      menuItemId: item.id,
      name: 'Café de regalo',
      stampCost: 5,
    })
    .returning();
  if (!reward) throw new Error('No se pudo crear la recompensa de prueba');
  return reward;
}

function setup(
  options: {
    clockStart?: Date;
    timeZone?: string;
    beforeQuery?: () => Promise<void>;
  } = {},
) {
  const clock = new TestClock(options.clockStart ?? new Date('2026-12-06T15:00:00.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const merchantRepository = createMerchantRepository(db);
  const baseMetricsRepository = createMerchantMetricsRepository(db);
  const metricsRepository = options.beforeQuery
    ? {
        getMetricsSnapshot: async (
          ...args: Parameters<typeof baseMetricsRepository.getMetricsSnapshot>
        ) => {
          await options.beforeQuery?.();
          return baseMetricsRepository.getMetricsSnapshot(...args);
        },
      }
    : baseMetricsRepository;
  const service = createMerchantMetricsService({
    repository: metricsRepository,
    now,
    ...(options.timeZone !== undefined && { timeZone: options.timeZone }),
  });
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const router = createMerchantMetricsRouter(service, authenticate, (userId, merchantId) =>
    merchantRepository.findMembership(userId, merchantId),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchantMetrics: router,
    }),
  );
  return {
    clock,
    http,
    tokenFor: (user: typeof users.$inferSelect) =>
      tokens.sign({
        userId: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      }),
    getMetrics: (merchantId: string, token: string) =>
      http.get(`${root}/${merchantId}/metrics`).auth(token, { type: 'bearer' }),
  };
}

describe('métricas del dueño', () => {
  it('rn22, rn23, rn24 y rn27 limitan las métricas al dueño verificado de un comercio activo y devuelven 403 a empleados', async () => {
    const { http, clock, tokenFor, getMetrics } = setup();
    const merchant = await createTestMerchant();
    const inactiveMerchant = await createTestMerchant({ active: false });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const otherOwner = await createUser(db, { emailVerifiedAt: clock.now() });
    const otherMerchant = await createTestMerchant();
    const unverifiedOwner = await createUser(db, { emailVerifiedAt: null });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const outsider = await createUser(db, { emailVerifiedAt: clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });
    const deactivatedOwner = await createUser(db, {
      emailVerifiedAt: clock.now(),
      deactivatedAt: clock.now(),
    });
    const unverifiedMerchant = await createTestMerchant();
    const deactivatedOwnerMerchant = await createTestMerchant();

    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, otherMerchant.id, { userId: otherOwner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, inactiveMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, unverifiedMerchant.id, {
      userId: unverifiedOwner.id,
      role: 'owner',
    });
    await createMerchantMember(db, deactivatedOwnerMerchant.id, {
      userId: deactivatedOwner.id,
      role: 'owner',
    });

    // Sin sesión y cuenta dada de baja → 401.
    const visitorRes = await http
      .get(`${root}/${merchant.id}/metrics`)
      .expect(401)
      .expect('Content-Type', problem)
      .expect('Cache-Control', 'no-store');
    expect(visitorRes.body).toMatchObject({ status: 401, code: 'unauthenticated' });

    const deactivatedRes = await getMetrics(
      deactivatedOwnerMerchant.id,
      await tokenFor(deactivatedOwner),
    )
      .expect(401)
      .expect('Content-Type', problem)
      .expect('Cache-Control', 'no-store');
    expect(deactivatedRes.body).toMatchObject({ status: 401, code: 'unauthenticated' });

    // UUID inválido → 400.
    const ownerToken = await tokenFor(owner);
    const badId = await getMetrics('no-es-uuid', ownerToken)
      .expect(400)
      .expect('Content-Type', problem);
    expect(badId.body).toMatchObject({ status: 400, code: 'validation_failed' });

    // Empleado del comercio → 403 (criterio de aceptación de #68).
    const staffRes = await getMetrics(merchant.id, await tokenFor(staff))
      .expect(403)
      .expect('Content-Type', problem)
      .expect('Cache-Control', 'no-store');
    expect(staffRes.body).toMatchObject({ status: 403, code: 'forbidden' });

    // Dueño sin verificar el email → 403 (RN-22).
    const unverifiedRes = await getMetrics(unverifiedMerchant.id, await tokenFor(unverifiedOwner))
      .expect(403)
      .expect('Content-Type', problem);
    expect(unverifiedRes.body).toMatchObject({ status: 403, code: 'forbidden' });

    // Ajeno, dueño de otro comercio, admin (RN-27), comercio inexistente y desactivado (RN-24) → 404.
    for (const [targetMerchantId, token] of [
      [merchant.id, await tokenFor(outsider)],
      [merchant.id, await tokenFor(otherOwner)],
      [merchant.id, await tokenFor(admin)],
      [randomUUID(), ownerToken],
      [inactiveMerchant.id, ownerToken],
    ] as const) {
      const res = await getMetrics(targetMerchantId, token)
        .expect(404)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ status: 404, code: 'not_found' });
    }
  });

  it('hu19 devuelve los 30 días en cero y estado Nuevo para un comercio sin actividad, siempre con no-store', async () => {
    const { clock, tokenFor, getMetrics } = setup({
      clockStart: new Date('2026-12-06T15:00:00.000Z'),
    });
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });

    const res = await getMetrics(merchant.id.toUpperCase(), await tokenFor(owner))
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const body = merchantMetricsResponseSchema.parse(res.body);
    expect(body.period).toEqual({ days: 30, from: '2026-11-07', to: '2026-12-06' });
    expect(body.visits.total).toBe(0);
    expect(body.visits.byDay).toHaveLength(30);
    expect(body.visits.byDay.every((day) => day.count === 0)).toBe(true);
    expect(body.redemptions).toEqual({ deliveredCount: 0 });
    expect(body.reviews).toEqual({
      periodAverageScore: null,
      periodReviewCount: 0,
      cumulativeAverageScore: null,
      cumulativeReviewCount: 0,
      isNew: true,
    });
  });

  it('hu19, rn25 y rn40 cuentan visitas por día excluyendo anuladas, fuera de ventana y de otros comercios', async () => {
    // 2026-12-06 02:30Z es todavía 2026-12-05 23:30 en Argentina → ventana [2026-11-06, 2026-12-05].
    const { clock, tokenFor, getMetrics } = setup({
      clockStart: new Date('2026-12-06T02:30:00.000Z'),
    });
    const merchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const otherStaff = await createUser(db, { emailVerifiedAt: clock.now() });
    const customerA = await createUser(db, { emailVerifiedAt: clock.now() });
    const customerB = await createUser(db, { emailVerifiedAt: clock.now() });
    const customerC = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, otherMerchant.id, { userId: otherStaff.id, role: 'staff' });

    // Entran en la ventana [2026-11-06, 2026-12-05].
    await createVisit(db, {
      customerId: customerA.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-11-06',
      clock,
    });
    await createVisit(db, {
      customerId: customerA.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      clock,
    });
    await createVisit(db, {
      customerId: customerB.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      clock,
    });

    // Visita anulada (RN-25): NO debe contarse.
    const voidedVisit = await createVisit(db, {
      customerId: customerC.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      clock,
    });
    await db
      .update(visits)
      .set({
        voided: true,
        voidedBy: owner.id,
        voidedAt: clock.now(),
        voidReason: 'Error de prueba',
      })
      .where(eq(visits.id, voidedVisit.id));

    // Fuera de la ventana (día 31 atrás y día siguiente en AR) y de otro comercio: NO deben contarse.
    await createVisit(db, {
      customerId: customerA.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-11-05',
      clock,
    });
    await createVisit(db, {
      customerId: customerA.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      clock,
    });
    await createVisit(db, {
      customerId: customerA.id,
      merchantId: otherMerchant.id,
      staffId: otherStaff.id,
      businessDate: '2026-12-05',
      clock,
    });

    const res = await getMetrics(merchant.id, await tokenFor(owner)).expect(200);
    const body = merchantMetricsResponseSchema.parse(res.body);
    expect(body.period).toEqual({ days: 30, from: '2026-11-06', to: '2026-12-05' });
    expect(body.visits.total).toBe(3);
    expect(body.visits.byDay[0]).toEqual({ date: '2026-11-06', count: 1 });
    expect(body.visits.byDay[29]).toEqual({ date: '2026-12-05', count: 2 });
    expect(body.visits.byDay.filter((day) => day.count > 0)).toEqual([
      { date: '2026-11-06', count: 1 },
      { date: '2026-12-05', count: 2 },
    ]);
  });

  it('hu19, rn07 y rn40 cuentan solo canjes entregados dentro de los 30 días cortados en hora de Argentina', async () => {
    // 2026-12-06 15:00Z → ventana AR [2026-11-07, 2026-12-06] = [2026-11-07T03:00Z, 2026-12-07T03:00Z).
    const { clock, tokenFor, getMetrics } = setup({
      clockStart: new Date('2026-12-06T15:00:00.000Z'),
    });
    const merchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    const reward = await createReward(merchant.id);
    const otherReward = await createReward(otherMerchant.id);

    const inWindowCreatedAt = new Date('2026-12-06T12:00:00.000Z');
    const inWindowExpiresAt = new Date('2026-12-06T12:15:00.000Z');

    await db.insert(redemptions).values([
      // Límite inferior exacto en AR (2026-11-07 00:00:00 AR): ENTRA.
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100001',
        status: 'delivered',
        createdAt: new Date('2026-11-07T02:55:00.000Z'),
        expiresAt: new Date('2026-11-07T03:10:00.000Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-11-07T03:00:00.000Z'),
      },
      // Dos entregas en el límite superior de AR (2026-12-06 23:59:59 AR = 2026-12-07 02:59:59Z):
      // rompe la simetría frente a UTC (en AR entran 3; en UTC entrarían solo 2).
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100002',
        status: 'delivered',
        createdAt: new Date('2026-12-07T02:50:00.000Z'),
        expiresAt: new Date('2026-12-07T03:05:00.000Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-12-07T02:59:59.000Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100009',
        status: 'delivered',
        createdAt: new Date('2026-12-07T02:52:00.000Z'),
        expiresAt: new Date('2026-12-07T03:07:00.000Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-12-07T02:59:59.000Z'),
      },
      // 1 segundo antes del inicio en AR (2026-11-06 23:59:59 AR): QUEDA AFUERA.
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100003',
        status: 'delivered',
        createdAt: new Date('2026-11-07T02:50:00.000Z'),
        expiresAt: new Date('2026-11-07T03:05:00.000Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-11-07T02:59:59.000Z'),
      },
      // 1 segundo después del cierre en AR (2026-12-07 00:00:00 AR): QUEDA AFUERA.
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100004',
        status: 'delivered',
        createdAt: new Date('2026-12-07T02:55:00.000Z'),
        expiresAt: new Date('2026-12-07T03:10:00.000Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-12-07T03:00:00.000Z'),
      },
      // Estados no entregados con fechas fijas dentro de la ventana: QUEDAN AFUERA.
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100005',
        status: 'pending',
        createdAt: inWindowCreatedAt,
        expiresAt: inWindowExpiresAt,
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100006',
        status: 'expired',
        createdAt: inWindowCreatedAt,
        expiresAt: inWindowExpiresAt,
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '100007',
        status: 'cancelled',
        createdAt: inWindowCreatedAt,
        expiresAt: inWindowExpiresAt,
        cancelledAt: inWindowCreatedAt,
      },
      // Entregado en otro comercio: QUEDA AFUERA.
      {
        customerId: customer.id,
        merchantId: otherMerchant.id,
        rewardId: otherReward.id,
        stampCost: 5,
        code: '100008',
        status: 'delivered',
        createdAt: inWindowCreatedAt,
        expiresAt: inWindowExpiresAt,
        deliveredBy: staff.id,
        deliveredAt: inWindowCreatedAt,
      },
    ]);

    const res = await getMetrics(merchant.id, await tokenFor(owner)).expect(200);
    expect(merchantMetricsResponseSchema.parse(res.body).redemptions).toEqual({
      deliveredCount: 3,
    });
  });

  it('hu19, rn13, rn14, rn16 y rn40 promedian solo reseñas publicadas y vigentes del período junto a la Puntuación acumulada', async () => {
    const { clock, tokenFor, getMetrics } = setup({
      clockStart: new Date('2026-12-06T15:00:00.000Z'),
    });
    // Acumulada cacheada con 4 reseñas (suma 17 → 4.3).
    const merchant = await createTestMerchant({ scoreSum: 17, reviewCount: 4 });
    const newMerchant = await createTestMerchant({ scoreSum: 9, reviewCount: 2 });
    const quietEstablishedMerchant = await createTestMerchant({ scoreSum: 20, reviewCount: 4 });
    const otherMerchant = await createTestMerchant({ scoreSum: 5, reviewCount: 1 });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, newMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, quietEstablishedMerchant.id, {
      userId: owner.id,
      role: 'owner',
    });

    const makeVisit = (targetMerchantId: string, businessDate: string) =>
      createVisit(db, {
        customerId: customer.id,
        merchantId: targetMerchantId,
        staffId: staff.id,
        businessDate,
        clock,
      });

    const vIn1 = await makeVisit(merchant.id, '2026-11-07');
    const vIn2 = await makeVisit(merchant.id, '2026-12-06');
    const vHidden = await makeVisit(merchant.id, '2026-12-04');
    const vDeleted = await makeVisit(merchant.id, '2026-12-03');
    const vOld = await makeVisit(merchant.id, '2026-11-06');
    const vAfterClose = await makeVisit(merchant.id, '2026-12-07');
    const vOther = await makeVisit(otherMerchant.id, '2026-12-05');
    const vNew = await makeVisit(newMerchant.id, '2026-12-05');

    await db.insert(reviews).values([
      // Publicadas dentro de los 30 días en AR (overall 5 y 4 → promedio 4.5).
      {
        visitId: vIn1.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 5,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-11-07T03:00:00.000Z'),
      },
      {
        visitId: vIn2.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 4,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-12-07T02:59:59.000Z'),
      },
      // Oculta por moderación (RN-16): NO entra.
      {
        visitId: vHidden.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        status: 'hidden',
        hiddenAt: clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'Spam',
        createdAt: new Date('2026-12-04T15:00:00.000Z'),
      },
      // Borrada por su autor (RN-13): NO entra.
      {
        visitId: vDeleted.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        deletedAt: clock.now(),
        createdAt: new Date('2026-12-03T15:00:00.000Z'),
      },
      // Creada 1 s antes del límite en AR (2026-11-06 23:59:59 AR): NO entra al período.
      {
        visitId: vOld.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 2,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-11-07T02:59:59.000Z'),
      },
      // Creada 1 s después del cierre en AR (2026-12-07 00:00:00 AR): NO entra al período.
      {
        visitId: vAfterClose.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-12-07T03:00:00.000Z'),
      },
      // De otro comercio: NO entra.
      {
        visitId: vOther.id,
        customerId: customer.id,
        merchantId: otherMerchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-12-05T15:00:00.000Z'),
      },
      // Comercio "Nuevo" (< 3 reseñas acumuladas) con 1 reseña en el período.
      {
        visitId: vNew.id,
        customerId: customer.id,
        merchantId: newMerchant.id,
        overall: 5,
        body: VALID_REVIEW_BODY,
        createdAt: new Date('2026-12-05T15:00:00.000Z'),
      },
    ]);

    const ownerToken = await tokenFor(owner);
    const establishedRes = await getMetrics(merchant.id, ownerToken).expect(200);
    expect(merchantMetricsResponseSchema.parse(establishedRes.body).reviews).toEqual({
      periodAverageScore: 4.5,
      periodReviewCount: 2,
      cumulativeAverageScore: 4.3,
      cumulativeReviewCount: 4,
      isNew: false,
    });

    const newRes = await getMetrics(newMerchant.id, ownerToken).expect(200);
    expect(merchantMetricsResponseSchema.parse(newRes.body).reviews).toEqual({
      periodAverageScore: 5,
      periodReviewCount: 1,
      cumulativeAverageScore: null,
      cumulativeReviewCount: 2,
      isNew: true,
    });

    // Comercio consolidado (isNew: false) sin reseñas en los últimos 30 días.
    const quietRes = await getMetrics(quietEstablishedMerchant.id, ownerToken).expect(200);
    expect(merchantMetricsResponseSchema.parse(quietRes.body).reviews).toEqual({
      periodAverageScore: null,
      periodReviewCount: 0,
      cumulativeAverageScore: 5,
      cumulativeReviewCount: 4,
      isNew: false,
    });
  });

  it('rn24 devuelve 404 si el comercio se desactiva entre la verificación de membresía y la consulta', async () => {
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: new Date('2026-12-06T12:00:00.000Z') });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const { tokenFor, getMetrics } = setup({
      beforeQuery: async () => {
        await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
      },
    });

    const res = await getMetrics(merchant.id, await tokenFor(owner))
      .expect(404)
      .expect('Content-Type', problem);
    expect(res.body).toMatchObject({
      status: 404,
      code: 'not_found',
      title: 'No encontramos este comercio',
    });
  });
});
