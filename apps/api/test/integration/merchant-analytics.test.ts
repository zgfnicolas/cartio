import { randomUUID } from 'node:crypto';
import {
  REDACTION_VERSION,
  merchantAnalyticsCustomersResponseSchema,
  merchantAnalyticsDiagnosisResponseSchema,
  merchantAnalyticsLoyaltyResponseSchema,
  merchantAnalyticsOperationsResponseSchema,
  merchantAnalyticsOverviewResponseSchema,
  merchantOkrTargetsResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  merchantTypes,
  openingHours,
  redemptions,
  reviewMenuItems,
  reviews,
  rewards,
  stamps,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantAnalyticsRepository } from '../../src/modules/merchants/merchants-analytics.repository.ts';
import { createMerchantAnalyticsService } from '../../src/modules/merchants/merchants-analytics.service.ts';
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

function setup(clockStart = new Date('2026-12-06T15:00:00.000Z')) {
  const clock = new TestClock(clockStart);
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const merchantRepository = createMerchantRepository(db);
  const metricsService = createMerchantMetricsService({
    repository: createMerchantMetricsRepository(db),
    now,
  });
  const analyticsService = createMerchantAnalyticsService({
    repository: createMerchantAnalyticsRepository(db),
    now,
  });
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const router = createMerchantMetricsRouter(
    metricsService,
    authenticate,
    (userId, merchantId) => merchantRepository.findMembership(userId, merchantId),
    analyticsService,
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
  };
}

describe('analítica ampliada del comercio (100 % OLTP)', () => {
  it('rn22, rn24 y rn27 restringe todos los endpoints (GET y PUT) al dueño verificado de un comercio activo y valida entradas con problem+json', async () => {
    const { http, clock, tokenFor } = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const unverifiedMerchant = await createMerchant(db, { typeSlug: 'cafe' });
    const otherActiveMerchant = await createMerchant(db, { typeSlug: 'cafe' });
    const inactiveMerchant = await createMerchant(db, { typeSlug: 'cafe', active: false });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const unverifiedOwner = await createUser(db, { emailVerifiedAt: null });
    const otherOwner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const outsider = await createUser(db, { emailVerifiedAt: clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });

    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, unverifiedMerchant.id, {
      userId: unverifiedOwner.id,
      role: 'owner',
    });
    await createMerchantMember(db, otherActiveMerchant.id, {
      userId: otherOwner.id,
      role: 'owner',
    });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, inactiveMerchant.id, { userId: owner.id, role: 'owner' });

    const ownerToken = await tokenFor(owner);
    const unverifiedOwnerToken = await tokenFor(unverifiedOwner);
    const otherOwnerToken = await tokenFor(otherOwner);
    const staffToken = await tokenFor(staff);
    const outsiderToken = await tokenFor(outsider);
    const adminToken = await tokenFor(admin);

    const getPaths = [
      'overview',
      'operations',
      'customers',
      'loyalty',
      'diagnosis',
      'goals',
      'export',
    ];

    for (const path of getPaths) {
      await http
        .get(`${root}/${merchant.id}/metrics/${path}`)
        .expect(401)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${unverifiedMerchant.id}/metrics/${path}`)
        .auth(unverifiedOwnerToken, { type: 'bearer' })
        .expect(403)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${merchant.id}/metrics/${path}`)
        .auth(staffToken, { type: 'bearer' })
        .expect(403)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${merchant.id}/metrics/${path}`)
        .auth(outsiderToken, { type: 'bearer' })
        .expect(404)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${merchant.id}/metrics/${path}`)
        .auth(otherOwnerToken, { type: 'bearer' })
        .expect(404)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${merchant.id}/metrics/${path}`)
        .auth(adminToken, { type: 'bearer' })
        .expect(404)
        .expect('Content-Type', problem);
      await http
        .get(`${root}/${inactiveMerchant.id}/metrics/${path}`)
        .auth(ownerToken, { type: 'bearer' })
        .expect(404)
        .expect('Content-Type', problem);
    }

    const validGoalsBody = {
      targets: [{ metricKey: 'visits_total', targetValue: 100, periodKind: 'monthly' }],
    };
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .send(validGoalsBody)
      .expect(401)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${unverifiedMerchant.id}/metrics/goals`)
      .auth(unverifiedOwnerToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(staffToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(outsiderToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(otherOwnerToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(adminToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${inactiveMerchant.id}/metrics/goals`)
      .auth(ownerToken, { type: 'bearer' })
      .send(validGoalsBody)
      .expect(404)
      .expect('Content-Type', problem);

    await http
      .get(`${root}/${randomUUID()}/metrics/overview`)
      .auth(ownerToken, { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);

    // Validación 400 con application/problem+json en todos los endpoints con query/body.
    for (const path of ['overview', 'operations', 'customers', 'loyalty', 'diagnosis', 'export']) {
      await http
        .get(`${root}/${merchant.id}/metrics/${path}?preset=custom`)
        .auth(ownerToken, { type: 'bearer' })
        .expect(400)
        .expect('Content-Type', problem);
    }
    await http
      .get(`${root}/${merchant.id}/metrics/export?section=invalida`)
      .auth(ownerToken, { type: 'bearer' })
      .expect(400)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(ownerToken, { type: 'bearer' })
      .send({ targets: [] })
      .expect(400)
      .expect('Content-Type', problem);
    await http
      .put(`${root}/${merchant.id}/metrics/goals`)
      .auth(ownerToken, { type: 'bearer' })
      .send({
        targets: [{ metricKey: 'average_score', targetValue: 6, periodKind: 'monthly' }],
      })
      .expect(400)
      .expect('Content-Type', problem);
  });

  it('rn06, rn07, rn13, rn14, rn16, rn23, rn25, rn40 y rn42 devuelve métricas consistentes, vence canjes pendientes y protege PII', async () => {
    const { http, clock, tokenFor } = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe', scoreSum: 5, reviewCount: 1 });
    const otherMerchant = await createMerchant(db, { typeSlug: 'cafe' });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { name: 'Lucía Pérez', emailVerifiedAt: clock.now() });
    const deactivatedStaff = await createUser(db, {
      name: 'Esteban Baja',
      emailVerifiedAt: clock.now(),
      deactivatedAt: clock.now(),
    });
    const customer = await createUser(db, {
      name: 'Juan Secreto',
      email: 'juan.secreto@example.test',
      emailVerifiedAt: clock.now(),
    });
    const otherStaff = await createUser(db, { emailVerifiedAt: clock.now() });

    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, merchant.id, { userId: deactivatedStaff.id, role: 'staff' });
    await createMerchantMember(db, otherMerchant.id, { userId: otherStaff.id, role: 'staff' });

    await db.insert(openingHours).values({
      merchantId: merchant.id,
      dayOfWeek: 6,
      opensAt: '09:00',
      closesAt: '21:00',
    });

    const [cat] = await db
      .insert(menuCategories)
      .values({ merchantId: merchant.id, name: 'Cafés' })
      .returning();
    const item = await createMenuItem(db, merchant.id, { categoryId: cat!.id, priceCents: 350000 });
    const [reward] = await db
      .insert(rewards)
      .values({
        merchantId: merchant.id,
        menuItemId: item.id,
        name: 'Espresso gratis',
        stampCost: 5,
      })
      .returning();

    // Visitas en fechas distintas; incluye borde horario RN-40 (02:59Z sábado AR vs 03:00Z domingo AR).
    const visitSatLate = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      clock,
    });
    await db
      .update(visits)
      .set({ createdAt: new Date('2026-12-06T02:59:00Z') })
      .where(eq(visits.id, visitSatLate.id));

    const visitSunMidnight = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: deactivatedStaff.id,
      businessDate: '2026-12-06',
      clock,
    });
    await db
      .update(visits)
      .set({ createdAt: new Date('2026-12-06T03:00:00Z') })
      .where(eq(visits.id, visitSunMidnight.id));

    const visitHiddenRev = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-03',
      clock,
    });
    const visitDeletedRev = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-02',
      clock,
    });
    const visitOldRedaction = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-01',
      clock,
    });
    const visitNullRedaction = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-11-30',
      clock,
    });

    const voided = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-04',
      clock,
    });
    await db
      .update(visits)
      .set({
        voided: true,
        voidedBy: owner.id,
        voidedAt: clock.now(),
        voidReason: 'Duplicada',
      })
      .where(eq(visits.id, voided.id));

    await createVisit(db, {
      customerId: customer.id,
      merchantId: otherMerchant.id,
      staffId: otherStaff.id,
      businessDate: '2026-12-05',
      clock,
    });

    // RN-07: 1 entregado, 1 vencido explícito, 1 pendiente con expiresAt vencido, 1 cancelado.
    const [deliveredRedemption] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 5,
        code: '123456',
        status: 'delivered',
        createdAt: new Date('2026-12-05T16:00:00Z'),
        expiresAt: new Date('2026-12-05T16:15:00Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-12-05T16:05:00Z'),
      })
      .returning();

    await db.insert(redemptions).values([
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 5,
        code: '223456',
        status: 'expired',
        createdAt: new Date('2026-12-05T15:00:00Z'),
        expiresAt: new Date('2026-12-05T15:15:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 5,
        code: '323456',
        status: 'pending',
        createdAt: new Date('2026-12-05T14:00:00Z'),
        expiresAt: new Date('2026-12-05T14:15:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 5,
        code: '423456',
        status: 'cancelled',
        createdAt: new Date('2026-12-05T13:00:00Z'),
        expiresAt: new Date('2026-12-05T13:15:00Z'),
        cancelledAt: new Date('2026-12-05T13:05:00Z'),
      },
    ]);

    // RN-06: vigente > 30d, por vencer <= 30d, vencido, anulado y canjeado.
    await db.insert(stamps).values([
      {
        customerId: customer.id,
        merchantId: merchant.id,
        visitId: visitSatLate.id,
        createdAt: new Date('2026-12-05T15:00:00Z'),
        expiresAt: new Date('2027-03-01T15:00:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        visitId: visitSunMidnight.id,
        createdAt: new Date('2026-12-05T15:00:00Z'),
        expiresAt: new Date('2026-12-20T15:00:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        visitId: visitHiddenRev.id,
        createdAt: new Date('2026-11-20T15:00:00Z'),
        expiresAt: new Date('2026-12-01T15:00:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        visitId: visitDeletedRev.id,
        createdAt: new Date('2026-12-02T15:00:00Z'),
        expiresAt: new Date('2027-03-01T15:00:00Z'),
        voidedAt: new Date('2026-12-04T15:00:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        visitId: visitOldRedaction.id,
        createdAt: new Date('2026-12-01T15:00:00Z'),
        expiresAt: new Date('2027-03-01T15:00:00Z'),
        redemptionId: deliveredRedemption!.id,
      },
    ]);

    // RN-13, RN-16, RN-42: publicada vigente, oculta, borrada, redactionVersion vieja y customNameRedacted null.
    const [rev] = await db
      .insert(reviews)
      .values({
        visitId: visitSatLate.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 5,
        food: 5,
        service: 4,
        waitTime: 'under_10',
        mealTime: 'lunch',
        serviceMode: 'dine_in',
        occasion: 'friends',
        spendPerPersonCents: 1200000,
        body: VALID_REVIEW_BODY,
        redactionVersion: REDACTION_VERSION,
        createdAt: new Date('2026-12-05T17:00:00Z'),
      })
      .returning();
    await db.insert(reviews).values([
      {
        visitId: visitHiddenRev.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        status: 'hidden',
        hiddenAt: clock.now(),
        hiddenBy: owner.id,
        hiddenReason: 'Moderada',
        redactionVersion: REDACTION_VERSION,
        createdAt: new Date('2026-12-03T17:00:00Z'),
      },
      {
        visitId: visitDeletedRev.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 1,
        body: VALID_REVIEW_BODY,
        deletedAt: clock.now(),
        redactionVersion: REDACTION_VERSION,
        createdAt: new Date('2026-12-02T17:00:00Z'),
      },
    ]);
    const [oldRedRev] = await db
      .insert(reviews)
      .values({
        visitId: visitOldRedaction.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 4,
        body: VALID_REVIEW_BODY,
        redactionVersion: REDACTION_VERSION - 1,
        createdAt: new Date('2026-12-01T17:00:00Z'),
      })
      .returning();
    const [nullRedRev] = await db
      .insert(reviews)
      .values({
        visitId: visitNullRedaction.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 4,
        body: VALID_REVIEW_BODY,
        redactionVersion: REDACTION_VERSION,
        createdAt: new Date('2026-11-30T17:00:00Z'),
      })
      .returning();

    await db.insert(reviewMenuItems).values([
      {
        reviewId: rev!.id,
        merchantId: merchant.id,
        menuItemId: item.id,
        score: 5,
        recommends: true,
      },
      {
        reviewId: rev!.id,
        merchantId: merchant.id,
        customName: 'Medialuna Juan',
        customNameRedacted: 'Medialuna [nombre]',
        score: 4,
        recommends: true,
      },
      {
        reviewId: oldRedRev!.id,
        merchantId: merchant.id,
        customName: 'Torta Secreta',
        customNameRedacted: 'Torta Vieja',
        score: 4,
        recommends: true,
      },
      {
        reviewId: nullRedRev!.id,
        merchantId: merchant.id,
        customName: 'Empanada Sin Redactar',
        customNameRedacted: null,
        score: 4,
        recommends: true,
      },
    ]);

    const token = await tokenFor(owner);

    const overviewRes = await http
      .get(`${root}/${merchant.id}/metrics/overview?preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const overview = merchantAnalyticsOverviewResponseSchema.parse(overviewRes.body);
    expect(overview.kpis.visitsTotal.value).toBe(6);
    expect(overview.kpis.redemptionsDelivered.value).toBe(1);
    expect(overview.kpis.cumulativeAverageScore).toEqual({
      value: null,
      reviewCount: 1,
      isNew: true,
    });
    expect(overview.guardrails.voidedVisitRatePct.value).toBe(14.3);
    expect(overview.guardrails.expiredRedemptionRatePct.value).toBe(50);
    expect(overview.guardrails.stampsExpiring30d).toBe(1);

    const opsRes = await http
      .get(`${root}/${merchant.id}/metrics/operations?preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const ops = merchantAnalyticsOperationsResponseSchema.parse(opsRes.body);
    expect(ops.byStaff.map((s) => s.staffShortName)).toContain('Lucía P.');
    expect(ops.byStaff.map((s) => s.staffShortName)).toContain('Usuario dado de baja');
    expect(JSON.stringify(ops.byStaff)).not.toContain('Esteban Baja');
    expect(ops.voidedSummary.voidedCount).toBe(1);
    expect(ops.heatmap.find((c) => c.dayOfWeek === 6 && c.hour === 23)?.visits).toBe(1);
    expect(ops.heatmap.find((c) => c.dayOfWeek === 0 && c.hour === 0)?.visits).toBe(1);

    const custRes = await http
      .get(`${root}/${merchant.id}/metrics/customers?preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const cust = merchantAnalyticsCustomersResponseSchema.parse(custRes.body);
    expect(cust.topCustomers[0]?.anonymousLabel).toBe('Cliente #1');
    expect(cust.topCustomers[0]?.totalVisits).toBe(6);
    expect(JSON.stringify(cust)).not.toContain('Juan Secreto');
    expect(JSON.stringify(cust)).not.toContain('juan.secreto@example.test');
    expect(JSON.stringify(cust)).not.toContain(customer.id);

    const loyaltyRes = await http
      .get(`${root}/${merchant.id}/metrics/loyalty?preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const loyalty = merchantAnalyticsLoyaltyResponseSchema.parse(loyaltyRes.body);
    expect(loyalty.stamps).toMatchObject({
      issuedInPeriod: 4,
      redeemedInPeriod: 1,
      expiredInPeriod: 1,
      voidedInPeriod: 1,
      activeBalance: 2,
      expiringIn30d: 1,
    });
    expect(loyalty.redemptionFunnel).toMatchObject({
      requested: 4,
      delivered: 1,
      expired: 2,
      cancelled: 1,
      medianDeliveryMinutes: 5,
    });
    expect(loyalty.rewardsRanking[0]?.deliveredCount).toBe(1);

    const diagRes = await http
      .get(`${root}/${merchant.id}/metrics/diagnosis?preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const diag = merchantAnalyticsDiagnosisResponseSchema.parse(diagRes.body);
    expect(diag.reviewCount).toBe(3);
    expect(diag.topMenuItems[0]?.menuItemId).toBe(item.id);
    expect(diag.customMenuItemMentions).toEqual([
      { nameRedacted: 'Medialuna [nombre]', count: 1, avgScore: 4 },
    ]);
    expect(JSON.stringify(diag)).not.toContain('Torta Vieja');
    expect(JSON.stringify(diag)).not.toContain('Torta Secreta');
    expect(JSON.stringify(diag)).not.toContain('Empanada Sin Redactar');

    // Guardar metas OKR concurrentes en orden inverso sin deadlock, leerlas y reflejarlas en overview.
    const [putA, putB] = await Promise.all([
      http
        .put(`${root}/${merchant.id}/metrics/goals`)
        .auth(token, { type: 'bearer' })
        .send({
          targets: [
            { metricKey: 'visits_total', targetValue: 250, periodKind: 'quarterly' },
            { metricKey: 'average_score', targetValue: 4.7, periodKind: 'monthly' },
          ],
        })
        .expect(200),
      http
        .put(`${root}/${merchant.id}/metrics/goals`)
        .auth(token, { type: 'bearer' })
        .send({
          targets: [
            { metricKey: 'average_score', targetValue: 4.7, periodKind: 'monthly' },
            { metricKey: 'visits_total', targetValue: 250, periodKind: 'quarterly' },
          ],
        })
        .expect(200),
    ]);
    const goals = merchantOkrTargetsResponseSchema.parse(putA.body);
    merchantOkrTargetsResponseSchema.parse(putB.body);
    expect(goals.targets.find((t) => t.metricKey === 'visits_total')).toMatchObject({
      targetValue: 250,
      periodKind: 'quarterly',
      isCustomTarget: true,
    });

    const getGoalsRes = await http
      .get(`${root}/${merchant.id}/metrics/goals`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const loadedGoals = merchantOkrTargetsResponseSchema.parse(getGoalsRes.body);
    expect(loadedGoals.targets.find((t) => t.metricKey === 'visits_total')?.targetValue).toBe(250);

    // Exportar CSV sin PII.
    const csvRes = await http
      .get(`${root}/${merchant.id}/metrics/export?format=csv&section=customers`)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Content-Type', /text\/csv/);
    expect(csvRes.text).toContain('Cliente #1');
    expect(csvRes.text).not.toContain('Juan Secreto');
  });

  it('aplica filtros combinables simétricos, acota topCustomers al período, neutraliza CSV Injection y limita exportaciones con 429', async () => {
    const { http, clock, tokenFor } = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { name: 'Lucía Pérez', emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });

    const [cat] = await db
      .insert(menuCategories)
      .values({ merchantId: merchant.id, name: 'Especiales' })
      .returning();
    const evilItem = await createMenuItem(db, merchant.id, {
      categoryId: cat!.id,
      name: '=SUM(A1:A2)',
      priceCents: 200000,
    });
    const [reward] = await db
      .insert(rewards)
      .values({
        merchantId: merchant.id,
        menuItemId: evilItem.id,
        name: 'Premio especial',
        stampCost: 3,
      })
      .returning();

    const visitPast = await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-11-14', // sábado
      clock,
    });
    await db
      .update(visits)
      .set({ createdAt: new Date('2026-11-14T15:00:00Z') })
      .where(eq(visits.id, visitPast.id));

    await db.insert(stamps).values({
      customerId: customer.id,
      merchantId: merchant.id,
      visitId: visitPast.id,
      createdAt: new Date('2026-11-14T15:00:00Z'),
      expiresAt: new Date('2027-05-01T15:00:00Z'),
    });

    // Canje entregado en noviembre y otro futuro en diciembre (fuera del rango custom).
    await db.insert(redemptions).values([
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 3,
        code: '511111',
        status: 'delivered',
        createdAt: new Date('2026-11-14T16:00:00Z'),
        expiresAt: new Date('2026-11-14T16:15:00Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-11-14T16:05:00Z'),
      },
      {
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 3,
        code: '522222',
        status: 'delivered',
        createdAt: new Date('2026-12-05T16:00:00Z'),
        expiresAt: new Date('2026-12-05T16:15:00Z'),
        deliveredBy: staff.id,
        deliveredAt: new Date('2026-12-05T16:05:00Z'),
      },
    ]);

    const [rev] = await db
      .insert(reviews)
      .values({
        visitId: visitPast.id,
        customerId: customer.id,
        merchantId: merchant.id,
        overall: 5,
        mealTime: 'lunch',
        serviceMode: 'dine_in',
        occasion: 'friends',
        waitTime: 'under_10',
        body: VALID_REVIEW_BODY,
        redactionVersion: REDACTION_VERSION,
        createdAt: new Date('2026-11-14T17:00:00Z'),
      })
      .returning();
    await db.insert(reviewMenuItems).values({
      reviewId: rev!.id,
      merchantId: merchant.id,
      menuItemId: evilItem.id,
      score: 5,
      recommends: true,
    });

    const token = await tokenFor(owner);
    const filterQs = [
      'preset=custom',
      'from=2026-11-01',
      'to=2026-11-30',
      'compare=none',
      'granularity=week',
      'method=customer_scans',
      'dayOfWeek=6',
      `staffId=${staff.id}`,
      'customerSegment=new',
      'mealTime=lunch',
      'serviceMode=dine_in',
      'occasion=friends',
      'waitTime=under_10',
      `categoryId=${cat!.id}`,
    ].join('&');

    const ovRes = await http
      .get(`${root}/${merchant.id}/metrics/overview?${filterQs}`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const ov = merchantAnalyticsOverviewResponseSchema.parse(ovRes.body);
    expect(ov.kpis.visitsTotal.value).toBe(1);
    expect(ov.meta.previousPeriod).toBeNull();
    expect(ov.meta.granularity).toBe('week');

    const custRes = await http
      .get(`${root}/${merchant.id}/metrics/customers?preset=custom&from=2026-11-01&to=2026-11-30`)
      .auth(token, { type: 'bearer' })
      .expect(200);
    const cust = merchantAnalyticsCustomersResponseSchema.parse(custRes.body);
    // El canje de diciembre no debe filtrarse al consultar noviembre.
    expect(cust.topCustomers[0]?.redemptionsDelivered).toBe(1);

    const loyaltyRes = await http
      .get(
        `${root}/${merchant.id}/metrics/loyalty?preset=custom&from=2026-11-01&to=2026-11-30&dayOfWeek=6&staffId=${staff.id}`,
      )
      .auth(token, { type: 'bearer' })
      .expect(200);
    const loyalty = merchantAnalyticsLoyaltyResponseSchema.parse(loyaltyRes.body);
    expect(loyalty.rewardsRanking[0]?.deliveredCount).toBe(loyalty.redemptionFunnel.delivered);

    // CSV Injection neutralizado + Content-Disposition + JSON export.
    const diagCsv = await http
      .get(`${root}/${merchant.id}/metrics/export?format=csv&section=diagnosis&preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Content-Disposition', /attachment; filename="cartio-metricas-diagnosis-/);
    expect(diagCsv.text.startsWith('\uFEFF')).toBe(true);
    expect(diagCsv.text).toContain("'=SUM(A1:A2)");

    const diagJson = await http
      .get(`${root}/${merchant.id}/metrics/export?format=json&section=diagnosis&preset=30d`)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Content-Type', /application\/json/);
    expect(diagJson.body).toMatchObject({ section: 'diagnosis' });

    // Ya se hicieron 2 requests a /export arriba; las siguientes 8 pasan y la 11.ª responde 429 con Retry-After.
    for (let i = 0; i < 8; i += 1) {
      await http
        .get(`${root}/${merchant.id}/metrics/export?format=json&section=overview`)
        .auth(token, { type: 'bearer' })
        .expect(200);
    }
    const limited = await http
      .get(`${root}/${merchant.id}/metrics/export?format=json&section=overview`)
      .auth(token, { type: 'bearer' })
      .expect(429)
      .expect('Content-Type', problem)
      .expect('Retry-After', /^\d+$/);
    expect(limited.body).toMatchObject({ code: 'rate_limited', status: 429 });
  });
});
