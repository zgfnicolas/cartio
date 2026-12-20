import { randomUUID } from 'node:crypto';
import {
  ownReviewListResponseSchema,
  ownReviewResponseSchema,
  reviewResponseSchema,
  REDACTION_VERSION,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuItems,
  merchantTypes,
  merchants,
  reviewMenuItems,
  reviews,
  users,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createPublicReviewsRepository } from '../../src/modules/reviews/reviews-public.repository.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from '../../src/modules/reviews/reviews.routes.ts';
import { REVIEW_WINDOW_MS } from '../../src/modules/reviews/reviews.rules.ts';
import { createReviewsService } from '../../src/modules/reviews/reviews.service.ts';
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
const root = '/api/v1/reviews';
const problem = /application\/problem\+json/;
const VALID_BODY =
  'Excelente atención, comida fresca y abundante. Volvería sin dudarlo con amigos y familia.';

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

const createTestMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

async function createVisitAt(input: {
  customerId: string;
  merchantId: string;
  staffId: string;
  businessDate: string;
  createdAt: Date;
}) {
  const clock = new TestClock(input.createdAt);
  const visit = await createVisit(db, {
    customerId: input.customerId,
    merchantId: input.merchantId,
    staffId: input.staffId,
    businessDate: input.businessDate,
    clock,
  });
  // Fija visits.createdAt al reloj del test para no depender de now() de PostgreSQL (RN-12).
  await db.update(visits).set({ createdAt: input.createdAt }).where(eq(visits.id, visit.id));
  return { ...visit, createdAt: input.createdAt };
}

function setup(
  options: {
    clockStart?: Date;
    beforeTransaction?: () => Promise<void>;
  } = {},
) {
  const clock = new TestClock(options.clockStart ?? new Date('2026-12-06T15:00:00.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const baseRepository = createReviewsRepository(db);
  const repository = options.beforeTransaction
    ? {
        transaction: async <T>(operation: Parameters<typeof baseRepository.transaction<T>>[0]) => {
          await options.beforeTransaction?.();
          return baseRepository.transaction(operation);
        },
      }
    : baseRepository;
  const service = createReviewsService({ repository, now });
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      reviews: createReviewsRouter(service, authenticate),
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
    postReview: (token: string, body: object) =>
      http.post(root).auth(token, { type: 'bearer' }).send(body),
  };
}

describe('creación de reseñas', () => {
  it('rn22, rn23 y rn27 exigen cliente activo y verificado y rechazan validación inválida con 400', async () => {
    const { http, clock, tokenFor, postReview } = setup();
    const merchant = await createTestMerchant();
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const verified = await createUser(db, { emailVerifiedAt: clock.now() });
    const unverified = await createUser(db, { emailVerifiedAt: null });
    const deactivated = await createUser(db, {
      emailVerifiedAt: clock.now(),
      deactivatedAt: clock.now(),
    });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });
    const visit = await createVisitAt({
      customerId: verified.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const validPayload = {
      visitId: visit.id,
      overall: 5,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 5, recommends: true }],
    };

    // Sin sesión y cuenta dada de baja → 401.
    const visitorRes = await http
      .post(root)
      .send(validPayload)
      .expect(401)
      .expect('Content-Type', problem)
      .expect('Cache-Control', 'no-store');
    expect(visitorRes.body).toMatchObject({ status: 401, code: 'unauthenticated' });

    const deactivatedRes = await postReview(await tokenFor(deactivated), validPayload)
      .expect(401)
      .expect('Content-Type', problem)
      .expect('Cache-Control', 'no-store');
    expect(deactivatedRes.body).toMatchObject({ status: 401, code: 'unauthenticated' });

    // Administrador (RN-27) y cliente sin verificar (RN-22) → 403.
    for (const user of [admin, unverified]) {
      const res = await postReview(await tokenFor(user), validPayload)
        .expect(403)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ status: 403, code: 'forbidden' });
    }

    // Validación Zod (RN-10) → 400.
    const verifiedToken = await tokenFor(verified);
    for (const invalid of [
      { ...validPayload, body: 'Demasiado corto' },
      { ...validPayload, items: [] },
      {
        ...validPayload,
        items: [
          { menuItemId: item.id, score: 4, recommends: true },
          { menuItemId: item.id.toUpperCase(), score: 5, recommends: true },
        ],
      },
      { ...validPayload, merchantId: merchant.id },
    ]) {
      const res = await postReview(verifiedToken, invalid)
        .expect(400)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ status: 400, code: 'validation_failed' });
    }
    expect(await db.select().from(reviews)).toEqual([]);
  });

  it('hu10 y rn14 crean la reseña con productos del menú (incluso agotados) y customName y actualizan score_sum y review_count atómicamente', async () => {
    const visitTime = new Date('2026-12-05T15:00:00.000Z');
    const reviewTime = new Date('2026-12-06T15:00:00.000Z');
    const { tokenFor, postReview } = setup({ clockStart: reviewTime });
    const merchant = await createTestMerchant();
    const availableItem = await createMenuItem(db, merchant.id, { name: 'Milanesa' });
    const [unavailableItem] = await db
      .insert(menuItems)
      .values({
        merchantId: merchant.id,
        categoryId: availableItem.categoryId,
        name: 'Empanada de carne',
        priceCents: 1200,
        available: false,
      })
      .returning();
    if (!unavailableItem) throw new Error('No se pudo crear el producto agotado de prueba');
    const staff = await createUser(db, { emailVerifiedAt: reviewTime });
    const customer1 = await createUser(db, { emailVerifiedAt: reviewTime });
    const customer2 = await createUser(db, { emailVerifiedAt: reviewTime });
    const visit1 = await createVisitAt({
      customerId: customer1.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: visitTime,
    });
    const visit2 = await createVisitAt({
      customerId: customer2.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: visitTime,
    });

    const firstRes = await postReview(await tokenFor(customer1), {
      visitId: visit1.id.toUpperCase(),
      overall: 5,
      food: 5,
      service: 4,
      ambience: 3,
      cleanliness: 2,
      valueForMoney: 1,
      mealTime: 'dinner',
      serviceMode: 'dine_in',
      occasion: 'friends',
      spendPerPersonCents: 1850000,
      waitTime: 'from_10_to_20',
      tags: ['friendly_staff', 'generous_portions'],
      title: 'Excelente lugar',
      body: VALID_BODY,
      wouldReturn: true,
      items: [
        {
          menuItemId: availableItem.id,
          score: 5,
          recommends: true,
          comment: 'Salió bien caliente',
          tags: ['abundante'],
        },
        {
          menuItemId: unavailableItem.id,
          score: 3,
          recommends: false,
        },
        {
          customName: 'Flan con dulce de leche',
          score: 4,
          recommends: true,
        },
      ],
    })
      .expect(201)
      .expect('Cache-Control', 'no-store');

    const created = reviewResponseSchema.parse(firstRes.body);
    expect(firstRes.headers.location).toBe(`${root}/${created.id}`);
    expect(created).toMatchObject({
      visitId: visit1.id,
      merchantId: merchant.id,
      overall: 5,
      food: 5,
      service: 4,
      ambience: 3,
      cleanliness: 2,
      valueForMoney: 1,
      mealTime: 'dinner',
      serviceMode: 'dine_in',
      occasion: 'friends',
      spendPerPersonCents: 1850000,
      waitTime: 'from_10_to_20',
      tags: ['friendly_staff', 'generous_portions'],
      title: 'Excelente lugar',
      body: VALID_BODY,
      wouldReturn: true,
      status: 'published',
      createdAt: reviewTime.toISOString(),
      editedAt: null,
    });
    expect(created.items).toMatchObject([
      {
        menuItemId: availableItem.id,
        customName: null,
        score: 5,
        recommends: true,
        comment: 'Salió bien caliente',
        tags: ['abundante'],
      },
      {
        menuItemId: unavailableItem.id,
        customName: null,
        score: 3,
        recommends: false,
        comment: null,
        tags: [],
      },
      {
        menuItemId: null,
        customName: 'Flan con dulce de leche',
        score: 4,
        recommends: true,
        comment: null,
        tags: [],
      },
    ]);

    // Segunda reseña en el mismo comercio acumula los contadores de comercio y producto.
    await postReview(await tokenFor(customer2), {
      visitId: visit2.id,
      overall: 3,
      body: VALID_BODY,
      items: [{ menuItemId: availableItem.id, score: 4, recommends: true }],
    }).expect(201);

    const [storedMerchant] = await db
      .select({ scoreSum: merchants.scoreSum, reviewCount: merchants.reviewCount })
      .from(merchants)
      .where(eq(merchants.id, merchant.id));
    expect(storedMerchant).toEqual({ scoreSum: 8, reviewCount: 2 });

    const [storedAvailable] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, availableItem.id));
    expect(storedAvailable).toEqual({ scoreSum: 9, reviewCount: 2 });

    const [storedUnavailable] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, unavailableItem.id));
    expect(storedUnavailable).toEqual({ scoreSum: 3, reviewCount: 1 });
  });

  it('hu10 y rn14 permiten crear una reseña solo con productos personalizados (customName) sin alterar menu_items', async () => {
    const visitTime = new Date('2026-12-05T15:00:00.000Z');
    const reviewTime = new Date('2026-12-06T15:00:00.000Z');
    const { tokenFor, postReview } = setup({ clockStart: reviewTime });
    const merchant = await createTestMerchant();
    const catalogItem = await createMenuItem(db, merchant.id, { name: 'Café filtrado' });
    const staff = await createUser(db, { emailVerifiedAt: reviewTime });
    const customer = await createUser(db, { emailVerifiedAt: reviewTime });
    const visit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: visitTime,
    });

    const res = await postReview(await tokenFor(customer), {
      visitId: visit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ customName: 'Budín de limón del día', score: 5, recommends: true }],
    }).expect(201);

    const created = reviewResponseSchema.parse(res.body);
    expect(created.items).toMatchObject([
      {
        menuItemId: null,
        customName: 'Budín de limón del día',
        score: 5,
        recommends: true,
        comment: null,
        tags: [],
      },
    ]);

    const [storedMerchant] = await db
      .select({ scoreSum: merchants.scoreSum, reviewCount: merchants.reviewCount })
      .from(merchants)
      .where(eq(merchants.id, merchant.id));
    expect(storedMerchant).toEqual({ scoreSum: 4, reviewCount: 1 });

    const [storedItem] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, catalogItem.id));
    expect(storedItem).toEqual({ scoreSum: 0, reviewCount: 0 });
  });

  it('rn14 acumula score_sum y review_count sin deadlocks ni lost updates ante reseñas concurrentes en orden inverso', async () => {
    const visitTime = new Date('2026-12-05T15:00:00.000Z');
    const reviewTime = new Date('2026-12-06T15:00:00.000Z');
    const { tokenFor, postReview } = setup({ clockStart: reviewTime });
    const merchant = await createTestMerchant();
    const itemA = await createMenuItem(db, merchant.id, { name: 'Tostado' });
    const [itemB] = await db
      .insert(menuItems)
      .values({
        merchantId: merchant.id,
        categoryId: itemA.categoryId,
        name: 'Medialuna',
        priceCents: 900,
      })
      .returning();
    if (!itemB) throw new Error('No se pudo crear el segundo producto de prueba');
    const staff = await createUser(db, { emailVerifiedAt: reviewTime });
    const customer1 = await createUser(db, { emailVerifiedAt: reviewTime });
    const customer2 = await createUser(db, { emailVerifiedAt: reviewTime });
    const visit1 = await createVisitAt({
      customerId: customer1.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: visitTime,
    });
    const visit2 = await createVisitAt({
      customerId: customer2.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: visitTime,
    });

    const token1 = await tokenFor(customer1);
    const token2 = await tokenFor(customer2);

    const [first, second] = await Promise.all([
      postReview(token1, {
        visitId: visit1.id,
        overall: 5,
        body: VALID_BODY,
        items: [
          { menuItemId: itemA.id, score: 5, recommends: true },
          { menuItemId: itemB.id, score: 3, recommends: false },
        ],
      }),
      postReview(token2, {
        visitId: visit2.id,
        overall: 4,
        body: VALID_BODY,
        items: [
          { menuItemId: itemB.id, score: 5, recommends: true },
          { menuItemId: itemA.id, score: 2, recommends: false },
        ],
      }),
    ]);

    expect([first.status, second.status]).toEqual([201, 201]);

    const [storedMerchant] = await db
      .select({ scoreSum: merchants.scoreSum, reviewCount: merchants.reviewCount })
      .from(merchants)
      .where(eq(merchants.id, merchant.id));
    expect(storedMerchant).toEqual({ scoreSum: 9, reviewCount: 2 });

    const [storedA] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, itemA.id));
    expect(storedA).toEqual({ scoreSum: 7, reviewCount: 2 });

    const [storedB] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, itemB.id));
    expect(storedB).toEqual({ scoreSum: 8, reviewCount: 2 });
  });

  it('rn08 impide que dueños y empleados reseñen su propio comercio, pero les permite reseñar otro', async () => {
    const { clock, tokenFor, postReview } = setup();
    const ownMerchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant();
    const ownItem = await createMenuItem(db, ownMerchant.id);
    const otherItem = await createMenuItem(db, otherMerchant.id);
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const otherStaff = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, ownMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, ownMerchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, otherMerchant.id, { userId: otherStaff.id, role: 'staff' });

    // Visita previa de alguien que luego pasó a ser dueño o empleado en su propio comercio (RN-08).
    const ownerVisitInOwn = await createVisitAt({
      customerId: owner.id,
      merchantId: ownMerchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: clock.now(),
    });
    const staffVisitInOwn = await createVisitAt({
      customerId: staff.id,
      merchantId: ownMerchant.id,
      staffId: owner.id,
      businessDate: '2026-12-05',
      createdAt: clock.now(),
    });
    const ownerVisitInOther = await createVisitAt({
      customerId: owner.id,
      merchantId: otherMerchant.id,
      staffId: otherStaff.id,
      businessDate: '2026-12-05',
      createdAt: clock.now(),
    });

    for (const [member, visit] of [
      [owner, ownerVisitInOwn],
      [staff, staffVisitInOwn],
    ] as const) {
      const res = await postReview(await tokenFor(member), {
        visitId: visit.id,
        overall: 5,
        body: VALID_BODY,
        items: [{ menuItemId: ownItem.id, score: 5, recommends: true }],
      })
        .expect(403)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({
        status: 403,
        code: 'forbidden',
        title: 'No podés reseñar tu propio comercio',
      });
    }

    // En otro comercio es un cliente más y sí puede reseñar.
    await postReview(await tokenFor(owner), {
      visitId: ownerVisitInOther.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: otherItem.id, score: 4, recommends: true }],
    }).expect(201);
  });

  it('rn10, rn24 y rn25 rechazan visitas ajenas o inexistentes (404), anuladas (409) y comercios desactivados (409)', async () => {
    const { clock, tokenFor, postReview } = setup();
    const activeMerchant = await createTestMerchant();
    const inactiveMerchant = await createTestMerchant({ active: false });
    const item = await createMenuItem(db, activeMerchant.id);
    const inactiveItem = await createMenuItem(db, inactiveMerchant.id);
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const alice = await createUser(db, { emailVerifiedAt: clock.now() });
    const bob = await createUser(db, { emailVerifiedAt: clock.now() });

    const bobVisit = await createVisitAt({
      customerId: bob.id,
      merchantId: activeMerchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const voidedVisit = await createVisitAt({
      customerId: alice.id,
      merchantId: activeMerchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: clock.now(),
    });
    await db
      .update(visits)
      .set({
        voided: true,
        voidedBy: owner.id,
        voidedAt: clock.now(),
        voidReason: 'Carga duplicada',
      })
      .where(eq(visits.id, voidedVisit.id));
    const inactiveVisit = await createVisitAt({
      customerId: alice.id,
      merchantId: inactiveMerchant.id,
      staffId: staff.id,
      businessDate: '2026-12-04',
      createdAt: clock.now(),
    });

    const aliceToken = await tokenFor(alice);
    // Visita de otro cliente y visita inexistente responden el mismo 404 (sin revelar existencia).
    for (const targetVisitId of [bobVisit.id, randomUUID()]) {
      const res = await postReview(aliceToken, {
        visitId: targetVisitId,
        overall: 4,
        body: VALID_BODY,
        items: [{ menuItemId: item.id, score: 4, recommends: true }],
      })
        .expect(404)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ status: 404, code: 'not_found' });
    }

    const voidedRes = await postReview(aliceToken, {
      visitId: voidedVisit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 4, recommends: true }],
    })
      .expect(409)
      .expect('Content-Type', problem);
    expect(voidedRes.body).toMatchObject({ status: 409, code: 'visit_voided' });

    const inactiveRes = await postReview(aliceToken, {
      visitId: inactiveVisit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: inactiveItem.id, score: 4, recommends: true }],
    })
      .expect(409)
      .expect('Content-Type', problem);
    expect(inactiveRes.body).toMatchObject({ status: 409, code: 'merchant_inactive' });
  });

  it('rn12 permite reseñar exactamente a las 7 × 24 h y rechaza un segundo después con reloj fijo', async () => {
    const visitTime = new Date('2026-12-01T15:00:00.000Z');
    const exactDeadline = new Date(visitTime.getTime() + REVIEW_WINDOW_MS);
    const { clock, tokenFor, postReview } = setup({ clockStart: exactDeadline });
    const merchant = await createTestMerchant();
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: visitTime });
    const customer = await createUser(db, { emailVerifiedAt: visitTime });
    const onTimeVisit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-01',
      createdAt: visitTime,
    });
    const lateVisit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-11-30',
      createdAt: new Date(visitTime.getTime() - 1000),
    });

    const token = await tokenFor(customer);
    await postReview(token, {
      visitId: onTimeVisit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 4, recommends: true }],
    }).expect(201);

    // 7 días + 1 segundo después de lateVisit: rechaza con 409 review_window_expired.
    const lateRes = await postReview(token, {
      visitId: lateVisit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 4, recommends: true }],
    })
      .expect(409)
      .expect('Content-Type', problem);
    expect(lateRes.body).toMatchObject({ status: 409, code: 'review_window_expired' });
    expect(clock.now()).toEqual(exactDeadline);
  });

  it('rn11 impide dos reseñas en la misma visita (secuencial, tras borrado lógico y en concurrencia)', async () => {
    const { clock, tokenFor, postReview } = setup();
    const merchant = await createTestMerchant();
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    const concurrentVisit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const deletedReviewVisit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: clock.now(),
    });
    const token = await tokenFor(customer);
    const payload = {
      visitId: concurrentVisit.id,
      overall: 5,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 5, recommends: true }],
    };

    // Dos POST simultáneos: uno crea (201) y el otro recibe 409; contadores suman solo una vez.
    const responses = await Promise.all([postReview(token, payload), postReview(token, payload)]);
    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
    const conflict = responses.find((res) => res.status === 409);
    expect(conflict?.body).toMatchObject({ status: 409, code: 'review_already_exists' });

    // Un tercer intento secuencial también recibe 409.
    await postReview(token, payload).expect(409).expect('Content-Type', problem);

    const [storedMerchant] = await db
      .select({ scoreSum: merchants.scoreSum, reviewCount: merchants.reviewCount })
      .from(merchants)
      .where(eq(merchants.id, merchant.id));
    expect(storedMerchant).toEqual({ scoreSum: 5, reviewCount: 1 });
    const [storedItem] = await db
      .select({ scoreSum: menuItems.scoreSum, reviewCount: menuItems.reviewCount })
      .from(menuItems)
      .where(eq(menuItems.id, item.id));
    expect(storedItem).toEqual({ scoreSum: 5, reviewCount: 1 });

    // Si una reseña previa fue borrada lógicamente (deleted_at), la visita sigue ocupada (RN-11).
    await db.insert(reviews).values({
      visitId: deletedReviewVisit.id,
      customerId: customer.id,
      merchantId: merchant.id,
      overall: 3,
      body: VALID_BODY,
      deletedAt: clock.now(),
    });
    const afterDeleteRes = await postReview(token, {
      visitId: deletedReviewVisit.id,
      overall: 4,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 4, recommends: true }],
    })
      .expect(409)
      .expect('Content-Type', problem);
    expect(afterDeleteRes.body).toMatchObject({ status: 409, code: 'review_already_exists' });
  });

  it('rn10 rechaza productos inexistentes, de otro comercio o archivados sin crear reseña ni tocar contadores', async () => {
    const { clock, tokenFor, postReview } = setup();
    const merchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant();
    const otherItem = await createMenuItem(db, otherMerchant.id);
    const archivedItem = await createMenuItem(db, merchant.id, { archivedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    const visit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const token = await tokenFor(customer);

    for (const badItemId of [randomUUID(), otherItem.id, archivedItem.id]) {
      const res = await postReview(token, {
        visitId: visit.id,
        overall: 4,
        body: VALID_BODY,
        items: [{ menuItemId: badItemId, score: 4, recommends: true }],
      })
        .expect(400)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ status: 400, code: 'invalid_menu_item' });
    }

    expect(await db.select().from(reviews)).toEqual([]);
    expect(await db.select().from(reviewMenuItems)).toEqual([]);
    const [storedMerchant] = await db
      .select({ scoreSum: merchants.scoreSum, reviewCount: merchants.reviewCount })
      .from(merchants)
      .where(eq(merchants.id, merchant.id));
    expect(storedMerchant).toEqual({ scoreSum: 0, reviewCount: 0 });
  });

  it('rn23 rechaza crear la reseña si la cuenta se da de baja antes de la transacción', async () => {
    const now = new Date('2026-12-06T15:00:00.000Z');
    const merchant = await createTestMerchant();
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: now });
    const customer = await createUser(db, { emailVerifiedAt: now });
    const visit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: now,
    });
    const { tokenFor, postReview } = setup({
      clockStart: now,
      beforeTransaction: async () => {
        await db.update(users).set({ deactivatedAt: now }).where(eq(users.id, customer.id));
      },
    });

    const res = await postReview(await tokenFor(customer), {
      visitId: visit.id,
      overall: 5,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 5, recommends: true }],
    })
      .expect(401)
      .expect('Content-Type', problem);
    expect(res.body).toMatchObject({ status: 401, code: 'unauthenticated' });
    expect(await db.select().from(reviews)).toEqual([]);
  });
});

describe('lecturas propias de reseñas', () => {
  it('rn10 y rn16 limitan contexto, listado y detalle a la persona verificada autora', async () => {
    const { http, clock, tokenFor, postReview } = setup();
    const merchant = await createTestMerchant();
    const item = await createMenuItem(db, merchant.id, { name: 'Empanada' });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const author = await createUser(db, { emailVerifiedAt: clock.now() });
    const other = await createUser(db, { emailVerifiedAt: clock.now() });
    const visit = await createVisitAt({
      customerId: author.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const authorToken = await tokenFor(author);

    await http
      .get(`${root}/visits/${visit.id}/context`)
      .auth(authorToken, { type: 'bearer' })
      .expect(200)
      .then(({ body }) => {
        expect(body).toMatchObject({
          visitId: visit.id,
          merchantId: merchant.id,
          merchantName: merchant.name,
          businessDate: '2026-12-06',
          daysRemaining: 7,
          menuItems: [{ id: item.id, name: 'Empanada' }],
        });
      });
    await http
      .get(`${root}/visits/${visit.id}/context`)
      .auth(await tokenFor(other), { type: 'bearer' })
      .expect(404);

    const created = await postReview(authorToken, {
      visitId: visit.id,
      overall: 5,
      body: VALID_BODY,
      items: [{ menuItemId: item.id, score: 5, recommends: true }],
    }).expect(201);
    const createdReview = reviewResponseSchema.parse(created.body);
    const ownList = await http
      .get(`${root}/mine`)
      .auth(authorToken, { type: 'bearer' })
      .expect(200);
    const ownListBody = ownReviewListResponseSchema.parse(ownList.body);
    expect(ownList.body).toMatchObject({
      items: [{ id: createdReview.id, merchantName: merchant.name }],
    });
    expect(ownListBody.items[0]).not.toHaveProperty('customerId');

    const detail = await http
      .get(`${root}/${createdReview.id}`)
      .auth(authorToken, { type: 'bearer' })
      .expect(200);
    expect(ownReviewResponseSchema.parse(detail.body)).toMatchObject({
      id: createdReview.id,
      status: 'published',
      photos: [],
    });
    await http
      .get(`${root}/mine`)
      .auth(await tokenFor(other), { type: 'bearer' })
      .expect(200)
      .then(({ body }) => {
        expect(ownReviewListResponseSchema.parse(body).items).toEqual([]);
      });
    await http
      .get(`${root}/${createdReview.id}`)
      .auth(await tokenFor(other), { type: 'bearer' })
      .expect(404);
  });
});

describe('anonimización de reseñas (RN-42)', () => {
  async function createdReview(options: { merchantName?: string; body: string }) {
    const { clock, tokenFor, postReview, http } = setup();
    const merchant = await createTestMerchant(
      options.merchantName ? { name: options.merchantName } : {},
    );
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    const visit = await createVisitAt({
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      createdAt: clock.now(),
    });
    const token = await tokenFor(customer);
    const response = await postReview(token, {
      visitId: visit.id,
      overall: 5,
      body: options.body,
      items: [
        { menuItemId: item.id, score: 5, recommends: true, comment: 'Llamame al 11-5555-1234' },
      ],
    }).expect(201);
    return {
      http,
      token,
      merchant,
      id: reviewResponseSchema.parse(response.body).id,
      review: reviewResponseSchema.parse(response.body),
    };
  }

  const stored = async (id: string) => {
    const [row] = await db.select().from(reviews).where(eq(reviews.id, id));
    if (!row) throw new Error('Falta la reseña');
    return row;
  };

  it('rn42 guarda el original para el autor y una versión anonimizada para el resto', async () => {
    const body =
      'Muy buena la comida, escribime a juan@gmail.com o llamá al 11-5555-1234 para reservar mesa.';
    const { id, review } = await createdReview({ body });

    expect(review.body).toBe(body);
    const row = await stored(id);
    expect(row.body).toBe(body);
    expect(row.bodyRedacted).toContain('[email]');
    expect(row.bodyRedacted).toContain('[teléfono]');
    expect(row.bodyRedacted).not.toMatch(/juan@gmail|5555/u);
    expect(row.redactionVersion).toBe(REDACTION_VERSION);

    const [items] = await db.select().from(reviewMenuItems).where(eq(reviewMenuItems.reviewId, id));
    expect(items?.comment).toBe('Llamame al 11-5555-1234');
    expect(items?.commentRedacted).toBe('Llamame al [teléfono]');

    // La búsqueda por palabras del asistente sale solo del texto anonimizado.
    const tsv = await db.execute(
      sql`SELECT search_tsv::text AS text FROM reviews WHERE id = ${id}`,
    );
    expect(JSON.stringify(tsv.rows)).not.toMatch(/5555|juan/u);
  });

  it('rn42 la edición recalcula la versión anonimizada con el texto nuevo', async () => {
    const { http, token, id } = await createdReview({ body: VALID_BODY });
    const edited =
      'Cambié de opinión: sigue siendo excelente, pasame tu número al 11 4444 9999 si querés ir.';

    await http
      .patch(`${root}/${id}`)
      .auth(token, { type: 'bearer' })
      .send({ body: edited })
      .expect(200);

    const row = await stored(id);
    expect(row.body).toBe(edited);
    expect(row.bodyRedacted).toContain('[teléfono]');
    expect(row.bodyRedacted).not.toContain('9999');
  });

  it('rn42 los nombres del comercio y de sus platos no se tachan como si fueran personas', async () => {
    const { id } = await createdReview({
      merchantName: 'Café Martín',
      body: 'Fuimos a Café Martín y nos atendió Marcelo, un genio. Volvemos pronto con toda la familia.',
    });

    const row = await stored(id);
    expect(row.bodyRedacted).toContain('Café Martín');
    expect(row.bodyRedacted).not.toContain('Marcelo');
  });

  it('rn42 falla cerrado: una reseña sin la versión vigente no sale al público', async () => {
    const { id, merchant } = await createdReview({ body: VALID_BODY });
    const publicRepository = createPublicReviewsRepository(db);
    const list = () => publicRepository.listPublishedByMerchant(merchant.id, { limit: 10 });

    expect(await list()).toHaveLength(1);
    await db.update(reviews).set({ redactionVersion: 0 }).where(eq(reviews.id, id));
    expect(await list()).toHaveLength(0);
  });
});
