import { randomBytes, randomUUID } from 'node:crypto';
import {
  adminReviewFlagListResponseSchema,
  customerQrResponseSchema,
  voidVisitResponseSchema,
} from '@cartio/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantMembers,
  merchants,
  redemptions,
  reviewFlags,
  reviews,
  rewards,
  stamps,
  visits,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { businessDateAt } from '../../src/lib/business-date.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createVisitReviewFlagRepository } from '../../src/modules/reviews/reviews-visit-flag.repository.ts';
import { createReviewModerationRepository } from '../../src/modules/reviews/reviews-moderation.repository.ts';
import { createReviewModerationRouter } from '../../src/modules/reviews/reviews-moderation.routes.ts';
import { createReviewModerationService } from '../../src/modules/reviews/reviews-moderation.service.ts';
import {
  createVisitReviewFlagService,
  voidedVisitFlagPrefix,
} from '../../src/modules/reviews/reviews-visit-flag.service.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from '../../src/modules/reviews/reviews.routes.ts';
import { createReviewsService } from '../../src/modules/reviews/reviews.service.ts';
import { createCheckoutRepository } from '../../src/modules/stamps/stamps-checkout.repository.ts';
import {
  createCheckoutRouter,
  createCustomerQrRouter,
} from '../../src/modules/stamps/stamps-checkout.routes.ts';
import { createCheckoutService } from '../../src/modules/stamps/stamps-checkout.service.ts';
import { createCheckoutQrTokens } from '../../src/modules/stamps/stamps-qr-token.ts';
import { createVisitVoidTransaction } from '../../src/modules/stamps/stamps-void.repository.ts';
import { createVisitVoidRouter } from '../../src/modules/stamps/stamps-void.routes.ts';
import { createVisitVoidService } from '../../src/modules/stamps/stamps-void.service.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const timeZone = 'America/Argentina/Buenos_Aires';
const problem = /application\/problem\+json/;
const reason = 'La caja registró la visita por error';
const visitRoute = (merchantId: string, visitId: string) =>
  `/api/v1/merchants/${merchantId}/visits/${visitId}/void`;
const reviewBody =
  'La comida estuvo muy rica y la atención fue amable durante la visita. Volvería con mi familia.';

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
});
afterAll(async () => db.$client.end());

type SetupOptions = {
  ageMs?: number;
  beforeStampLock?: () => void;
  afterStampLock?: () => Promise<void>;
  failFlag?: boolean;
  beforeVoidVisitLock?: () => void;
  beforeRestoreVisitLock?: () => void;
  afterRestoreVisitLock?: () => Promise<void>;
};

async function setup(options: SetupOptions = {}) {
  const clock = new TestClock(new Date('2026-01-04T15:00:00.000Z'));
  const now = () => clock.now();
  const registeredAt = new TestClock(new Date(now().getTime() - (options.ageMs ?? 30_000)));
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const auth = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
  });
  const merchant = await createMerchant(db);
  const owner = await createUser(db, { emailVerifiedAt: now() });
  const staff = await createUser(db, { emailVerifiedAt: now() });
  const customer = await createUser(db, { emailVerifiedAt: now() });
  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
  const visit = await createVisit(db, {
    merchantId: merchant.id,
    customerId: customer.id,
    staffId: staff.id,
    businessDate: businessDateAt(registeredAt.now(), timeZone),
    clock: registeredAt,
  });
  await db.update(visits).set({ createdAt: registeredAt.now() }).where(eq(visits.id, visit.id));
  const stamp = await createStamp(db, visit, registeredAt);

  const logger = { info: vi.fn() };
  const service = createVisitVoidService({
    transaction: (run) =>
      db.transaction((tx) => {
        const visitTx = createVisitVoidTransaction(tx);
        const reviewRepo = createVisitReviewFlagRepository(tx);
        return run({
          visits: {
            ...visitTx,
            lockVisit(...args) {
              options.beforeVoidVisitLock?.();
              return visitTx.lockVisit(...args);
            },
            async lockStamp(visitId) {
              options.beforeStampLock?.();
              const row = await visitTx.lockStamp(visitId);
              await options.afterStampLock?.();
              return row;
            },
          },
          reviews: createVisitReviewFlagService({
            ...reviewRepo,
            async flagReview(...args) {
              await reviewRepo.flagReview(...args);
              if (options.failFlag) throw new Error('Falló la escritura de la denuncia');
            },
          }),
        });
      }),
    logger,
    now,
  });
  const merchantRepository = createMerchantRepository(db);
  const membership = (id: string, merchantId: string) =>
    merchantRepository.findMembership(id, merchantId);
  const checkout = createCheckoutService({
    repository: createCheckoutRepository(db),
    tokens: createCheckoutQrTokens(randomBytes(32).toString('hex')),
    logger,
    timeZone,
    now,
  });
  const moderation = createReviewModerationRepository(db);
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchants: createVisitVoidRouter(service, authenticate, membership).use(
        createCheckoutRouter(checkout, authenticate, membership, () => {}),
      ),
      profile: createCustomerQrRouter(checkout, authenticate),
      reviews: createReviewsRouter(
        createReviewsService({ repository: createReviewsRepository(db), now }),
        authenticate,
      ),
      reviewModeration: createReviewModerationRouter(
        createReviewModerationService({
          repository: {
            ...moderation,
            transaction: (run) =>
              moderation.transaction((tx) =>
                run({
                  ...tx,
                  async lockReviewVisit(reviewId) {
                    options.beforeRestoreVisitLock?.();
                    const visit = await tx.lockReviewVisit(reviewId);
                    await options.afterRestoreVisitLock?.();
                    return visit;
                  },
                }),
              ),
          },
          now,
          logger: { info: vi.fn() },
        }),
        authenticate,
      ),
    }),
  );
  const tokenFor = (user: typeof users.$inferSelect) =>
    tokens.sign({
      userId: user.id,
      role: user.role,
      emailVerified: user.emailVerifiedAt !== null,
    });
  const ownerToken = await tokenFor(owner);
  return {
    http,
    logger,
    clock,
    owner,
    staff,
    customer,
    merchant,
    visit,
    stamp,
    tokenFor,
    ownerToken,
    voidRequest: (textReason = reason, id = visit.id, commerce = merchant.id) =>
      http
        .post(visitRoute(commerce, id))
        .auth(ownerToken, { type: 'bearer' })
        .send({ reason: textReason }),
    postReview: async () => {
      const token = await tokenFor(customer);
      return http
        .post('/api/v1/reviews')
        .auth(token, { type: 'bearer' })
        .send({
          visitId: visit.id,
          overall: 5,
          body: reviewBody,
          items: [{ customName: 'Tarta', score: 5, recommends: true }],
        });
    },
  };
}

async function addReview(visit: typeof visits.$inferSelect) {
  const [review] = await db
    .insert(reviews)
    .values({
      visitId: visit.id,
      merchantId: visit.merchantId,
      customerId: visit.customerId,
      overall: 5,
      body: reviewBody,
    })
    .returning();
  if (!review) throw new Error('No se creó la reseña de prueba');
  return review;
}

async function addPendingRedemption(visit: typeof visits.$inferSelect, at: Date) {
  const item = await createMenuItem(db, visit.merchantId);
  const [reward] = await db
    .insert(rewards)
    .values({
      merchantId: visit.merchantId,
      menuItemId: item.id,
      name: 'Premio de prueba',
      stampCost: 1,
    })
    .returning();
  if (!reward) throw new Error('No se creó la recompensa de prueba');
  const [redemption] = await db
    .insert(redemptions)
    .values({
      merchantId: visit.merchantId,
      customerId: visit.customerId,
      rewardId: reward.id,
      stampCost: 1,
      code: '123456',
      createdAt: at,
      expiresAt: new Date(at.getTime() + 900_000),
    })
    .returning();
  if (!redemption) throw new Error('No se creó el canje de prueba');
  return redemption;
}

// Reproduce la parte de la entrega del #58 que compite por el sello, en PostgreSQL real.
function deliverFixture(input: {
  stampId: string;
  redemptionId: string;
  staffId: string;
  at: Date;
  beforeLock?: () => void;
  afterLock?: () => Promise<void>;
}) {
  return db.transaction(async (tx) => {
    const [redemption] = await tx
      .select()
      .from(redemptions)
      .where(and(eq(redemptions.id, input.redemptionId), eq(redemptions.status, 'pending')))
      .for('update');
    if (!redemption) return false;
    input.beforeLock?.();
    const [stamp] = await tx
      .select()
      .from(stamps)
      .where(eq(stamps.id, input.stampId))
      .for('update');
    await input.afterLock?.();
    if (!stamp || stamp.voidedAt || stamp.redemptionId) return false;
    const [consumed] = await tx
      .update(stamps)
      .set({ redemptionId: redemption.id })
      .where(and(eq(stamps.id, stamp.id), isNull(stamps.voidedAt), isNull(stamps.redemptionId)))
      .returning({ id: stamps.id });
    if (!consumed) return false;
    await tx
      .update(redemptions)
      .set({ status: 'delivered', deliveredBy: input.staffId, deliveredAt: input.at })
      .where(eq(redemptions.id, redemption.id));
    return true;
  });
}

describe('anulación de visitas', () => {
  it('rn25 anula la visita y el sello, registra auditoría y la visita sigue ocupando el día', async () => {
    const {
      http,
      voidRequest,
      clock,
      owner,
      staff,
      customer,
      merchant,
      visit,
      stamp,
      logger,
      tokenFor,
      postReview,
    } = await setup();
    const response = await voidRequest(`  ${reason}  `).expect(200);
    expect(voidVisitResponseSchema.parse(response.body)).toEqual({
      visitId: visit.id,
      voidedAt: clock.now().toISOString(),
    });
    const [savedVisit] = await db.select().from(visits).where(eq(visits.id, visit.id));
    expect(savedVisit).toMatchObject({
      voided: true,
      voidedAt: clock.now(),
      voidedBy: owner.id,
      voidReason: reason,
      businessDate: visit.businessDate,
    });
    const [savedStamp] = await db.select().from(stamps).where(eq(stamps.id, stamp.id));
    expect(savedStamp).toMatchObject({ voidedAt: clock.now(), redemptionId: null });
    expect(await db.select().from(reviewFlags)).toEqual([]);
    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      { event: 'visit.voided', visitId: visit.id, merchantId: merchant.id, ownerId: owner.id },
      expect.any(String),
    );
    const review = await postReview();
    expect(review.status, JSON.stringify(review.body)).toBe(409);
    expect(review.body).toMatchObject({ code: 'visit_voided' });
    const qr = customerQrResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/qr')
          .auth(await tokenFor(customer), { type: 'bearer' })
          .expect(201)
      ).body,
    );
    const again = await http
      .post(`/api/v1/merchants/${merchant.id}/visits`)
      .auth(await tokenFor(staff), { type: 'bearer' })
      .send({ token: qr.token })
      .expect(409)
      .expect('Content-Type', problem);
    expect(again.body).toMatchObject({ code: 'already_visited_today' });
    await voidRequest().expect(409).expect('Content-Type', problem);
    expect(logger.info).toHaveBeenCalledTimes(1);
  });

  it('rn25 permite anular a las 24 horas exactas', async () => {
    const { voidRequest } = await setup({ ageMs: 86_400_000 });
    await voidRequest().expect(200);
  });

  it('rn25 rechaza la visita después de 24 horas sin modificar el sello', async () => {
    const { voidRequest, stamp, logger } = await setup({ ageMs: 86_400_001 });
    const response = await voidRequest().expect(409).expect('Content-Type', problem);
    expect(response.body).toMatchObject({ code: 'visit_window_closed' });
    const [unchanged] = await db.select().from(stamps).where(eq(stamps.id, stamp.id));
    expect(unchanged?.voidedAt).toBeNull();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn22 y rn24 restringen la anulación al dueño verificado del comercio activo', async () => {
    const { http, owner, staff, customer, merchant, visit, clock, voidRequest, tokenFor } =
      await setup();
    const path = visitRoute(merchant.id, visit.id);
    await http.post(path).send({ reason }).expect(401).expect('Content-Type', problem);
    await http
      .post(path)
      .auth(await tokenFor(staff), { type: 'bearer' })
      .send({ reason })
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .post(path)
      .auth(await tokenFor(customer), { type: 'bearer' })
      .send({ reason })
      .expect(404)
      .expect('Content-Type', problem);
    const unverified = await createUser(db);
    const another = await createMerchant(db);
    await createMerchantMember(db, another.id, { userId: unverified.id, role: 'owner' });
    await http
      .post(visitRoute(another.id, visit.id))
      .auth(await tokenFor(unverified), { type: 'bearer' })
      .send({ reason })
      .expect(403)
      .expect('Content-Type', problem);
    await db
      .update(merchantMembers)
      .set({ userId: owner.id })
      .where(eq(merchantMembers.userId, unverified.id));
    await voidRequest(reason, visit.id, another.id).expect(404).expect('Content-Type', problem);
    await voidRequest(reason, randomUUID()).expect(404).expect('Content-Type', problem);
    await voidRequest('  😃  ').expect(400).expect('Content-Type', problem);
    await voidRequest(reason, 'id-invalido').expect(400).expect('Content-Type', problem);
    await db
      .update(merchants)
      .set({ active: false, updatedAt: clock.now() })
      .where(eq(merchants.id, merchant.id));
    await voidRequest().expect(404).expect('Content-Type', problem);
  });

  it('rn16 y rn25 denuncian una reseña existente sin cambiar su publicación', async () => {
    const { voidRequest, visit, owner } = await setup();
    const review = await addReview(visit);
    await voidRequest().expect(200);
    expect(await db.select().from(reviewFlags)).toEqual([
      expect.objectContaining({
        reviewId: review.id,
        userId: owner.id,
        status: 'open',
        reason: `${voidedVisitFlagPrefix}${reason}`,
      }),
    ]);
    const [published] = await db.select().from(reviews).where(eq(reviews.id, review.id));
    expect(published).toMatchObject({ status: 'published', hiddenAt: null, deletedAt: null });
  });

  it.each(['open', 'rejected', 'accepted'] as const)(
    'rn25 conserva o reabre la denuncia previa en estado %s',
    async (status) => {
      const { voidRequest, visit, owner, clock } = await setup();
      const review = await addReview(visit);
      const admin = await createUser(db, { role: 'admin' });
      const [original] = await db
        .insert(reviewFlags)
        .values({
          reviewId: review.id,
          userId: owner.id,
          reason: 'Motivo de la denuncia previa',
          status,
          resolvedAt: status === 'open' ? null : clock.now(),
          resolvedBy: status === 'open' ? null : admin.id,
        })
        .returning();
      await voidRequest().expect(200);
      expect(await db.select().from(reviewFlags)).toEqual([
        expect.objectContaining({
          id: original?.id,
          status: 'open',
          resolvedAt: null,
          resolvedBy: null,
          reason:
            status === 'open'
              ? 'Motivo de la denuncia previa'
              : `${voidedVisitFlagPrefix}${reason}`,
        }),
      ]);
    },
  );

  it('rn25 revierte visita, sello y denuncia cuando la transacción falla', async () => {
    const { voidRequest, visit, stamp, logger } = await setup({ failFlag: true });
    await addReview(visit);
    await voidRequest().expect(500).expect('Content-Type', problem);
    const [savedVisit] = await db.select().from(visits).where(eq(visits.id, visit.id));
    const [savedStamp] = await db.select().from(stamps).where(eq(stamps.id, stamp.id));
    expect(savedVisit).toMatchObject({ voided: false, voidedAt: null });
    expect(savedStamp?.voidedAt).toBeNull();
    expect(await db.select().from(reviewFlags)).toEqual([]);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn25 no denuncia una reseña ya oculta: la moderación ya decidió y no se puede restaurar', async () => {
    const { voidRequest, visit, clock } = await setup();
    const review = await addReview(visit);
    const admin = await createUser(db, { role: 'admin' });
    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'spam',
      })
      .where(eq(reviews.id, review.id));
    await voidRequest().expect(200);
    expect(await db.select().from(reviewFlags)).toEqual([]);
  });

  it.each(['restore', 'void'] as const)(
    'rn16 y rn25 serializan restaurar y anular cuando %s toma el bloqueo primero',
    async (first) => {
      const held = Promise.withResolvers<void>();
      const attempted = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const pause = () => {
        held.resolve();
        return release.promise;
      };
      const { http, voidRequest, visit, clock, tokenFor } = await setup(
        first === 'restore'
          ? { afterRestoreVisitLock: pause, beforeVoidVisitLock: attempted.resolve }
          : { afterStampLock: pause, beforeRestoreVisitLock: attempted.resolve },
      );
      const review = await addReview(visit);
      const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });
      await db
        .update(reviews)
        .set({ status: 'hidden', hiddenAt: clock.now(), hiddenBy: admin.id })
        .where(eq(reviews.id, review.id));
      const token = await tokenFor(admin);
      const restore = () =>
        http
          .post(`/api/v1/admin/reviews/${review.id}/restore`)
          .auth(token, { type: 'bearer' })
          .then((response) => response);
      const cancel = () => voidRequest().then((response) => response);
      const firstRequest = first === 'restore' ? restore() : cancel();
      try {
        await Promise.race([
          held.promise,
          firstRequest.then(() => {
            throw new Error('La primera operación terminó antes de tomar el bloqueo');
          }),
        ]);
        const secondRequest = first === 'restore' ? cancel() : restore();
        await Promise.race([
          attempted.promise,
          secondRequest.then(() => {
            throw new Error('La segunda operación terminó antes de concurrir');
          }),
        ]);
        release.resolve();
        const [a, b] = await Promise.all([firstRequest, secondRequest]);
        expect([a.status, b.status]).toEqual(first === 'restore' ? [204, 200] : [200, 409]);
        const [saved] = await db.select().from(reviews).where(eq(reviews.id, review.id));
        const flags = await db
          .select()
          .from(reviewFlags)
          .where(eq(reviewFlags.reviewId, review.id));
        expect(saved?.status).toBe(first === 'restore' ? 'published' : 'hidden');
        expect(flags.map(({ status }) => status)).toEqual(first === 'restore' ? ['open'] : []);
      } finally {
        release.resolve();
      }
    },
  );

  it('rn25 no denuncia una reseña borrada ni reabre una denuncia resuelta sobre ella', async () => {
    const { voidRequest, visit, owner, clock } = await setup();
    const review = await addReview(visit);
    const admin = await createUser(db, { role: 'admin' });
    // El dueño la había denunciado a mano, el admin rechazó y después el autor la borró.
    const [original] = await db
      .insert(reviewFlags)
      .values({
        reviewId: review.id,
        userId: owner.id,
        reason: 'Motivo de la denuncia previa',
        status: 'rejected',
        resolvedAt: clock.now(),
        resolvedBy: admin.id,
      })
      .returning();
    await db.update(reviews).set({ deletedAt: clock.now() }).where(eq(reviews.id, review.id));
    await voidRequest().expect(200);
    // La denuncia queda resuelta como estaba: una reseña borrada no cambia con la moderación.
    expect(await db.select().from(reviewFlags)).toEqual([
      expect.objectContaining({ id: original?.id, status: 'rejected' }),
    ]);
  });

  it('rn25 y rn16 la denuncia automática llega a la cola del admin y aceptarla oculta la reseña', async () => {
    const { voidRequest, visit, tokenFor, http } = await setup();
    const review = await addReview(visit);
    // El alta real de una reseña suma estos contadores; el fixture los reproduce para que
    // el descuento de la moderación no viole ck_merchants_score_sum.
    await db
      .update(merchants)
      .set({ scoreSum: 5, reviewCount: 1 })
      .where(eq(merchants.id, visit.merchantId));
    await voidRequest().expect(200);

    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: new Date() });
    const adminToken = await tokenFor(admin);
    const queue = await http
      .get('/api/v1/admin/review-flags')
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    const parsed = adminReviewFlagListResponseSchema.parse(queue.body);
    expect(parsed.items).toHaveLength(1);
    expect(parsed.items[0]).toMatchObject({
      reason: `${voidedVisitFlagPrefix}${reason}`,
      review: { id: review.id, status: 'published' },
    });

    // RN-16: aceptar la denuncia automática oculta la reseña y resuelve la cola.
    const flagId = parsed.items[0]!.id;
    await http
      .post(`/api/v1/admin/review-flags/${flagId}/accept`)
      .auth(adminToken, { type: 'bearer' })
      .expect(200);
    const [hidden] = await db.select().from(reviews).where(eq(reviews.id, review.id));
    expect(hidden).toMatchObject({
      status: 'hidden',
      hiddenBy: admin.id,
      hiddenReason: `${voidedVisitFlagPrefix}${reason}`,
    });
    // Y la reseña deja de contar en la Puntuación del comercio (RN-14, RN-16).
    const [scored] = await db.select().from(merchants).where(eq(merchants.id, visit.merchantId));
    expect(scored).toMatchObject({ scoreSum: 0, reviewCount: 0 });
  });

  it('rn25 si la entrega tiene el bloqueo primero, la anulación ve el sello consumido', async () => {
    const entered = Promise.withResolvers<void>();
    const locked = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const { voidRequest, clock, visit, stamp, staff, logger } = await setup({
      beforeStampLock: entered.resolve,
    });
    const redemption = await addPendingRedemption(visit, clock.now());
    const delivery = deliverFixture({
      stampId: stamp.id,
      redemptionId: redemption.id,
      staffId: staff.id,
      at: clock.now(),
      afterLock: () => {
        locked.resolve();
        return release.promise;
      },
    });
    await Promise.race([locked.promise, delivery]);
    const voiding = voidRequest()
      .expect(409)
      .expect('Content-Type', problem)
      .then((response) => response)
      .finally(release.resolve);
    await entered.promise;
    release.resolve();
    const [delivered, conflict] = await Promise.all([delivery, voiding]);
    expect(delivered).toBe(true);
    expect(conflict.body).toMatchObject({ code: 'stamp_already_consumed' });
    const [savedVisit] = await db.select().from(visits).where(eq(visits.id, visit.id));
    const [savedStamp] = await db.select().from(stamps).where(eq(stamps.id, stamp.id));
    expect(savedVisit?.voided).toBe(false);
    expect(savedStamp).toMatchObject({ redemptionId: redemption.id, voidedAt: null });
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rn25 si la anulación tiene el bloqueo primero, la entrega deja el canje pendiente', async () => {
    const locked = Promise.withResolvers<void>();
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const { voidRequest, clock, visit, stamp, staff } = await setup({
      afterStampLock: () => {
        locked.resolve();
        return release.promise;
      },
    });
    const redemption = await addPendingRedemption(visit, clock.now());
    const voiding = voidRequest()
      .expect(200)
      .then((response) => response);
    await Promise.race([locked.promise, voiding]);
    const delivery = deliverFixture({
      stampId: stamp.id,
      redemptionId: redemption.id,
      staffId: staff.id,
      at: clock.now(),
      beforeLock: entered.resolve,
    }).finally(release.resolve);
    await entered.promise;
    release.resolve();
    const [delivered] = await Promise.all([delivery, voiding]);
    expect(delivered).toBe(false);
    const [pending] = await db.select().from(redemptions).where(eq(redemptions.id, redemption.id));
    const [savedStamp] = await db.select().from(stamps).where(eq(stamps.id, stamp.id));
    expect(pending?.status).toBe('pending');
    expect(savedStamp).toMatchObject({ voidedAt: clock.now(), redemptionId: null });
  });
});
