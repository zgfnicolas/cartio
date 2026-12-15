import { randomUUID } from 'node:crypto';
import {
  acceptReviewFlagResponseSchema,
  adminModerationResponseSchema,
  adminReviewFlagListResponseSchema,
  ownReviewResponseSchema,
  reviewFlagResponseSchema,
  reviewResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuItems,
  merchantTypes,
  merchants,
  reviewFlags,
  reviews,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createReviewFlagsRepository } from '../../src/modules/reviews/reviews-flags.repository.ts';
import { createReviewFlagsRouter } from '../../src/modules/reviews/reviews-flags.routes.ts';
import { createReviewFlagsService } from '../../src/modules/reviews/reviews-flags.service.ts';
import { createReviewModerationRepository } from '../../src/modules/reviews/reviews-moderation.repository.ts';
import { createReviewModerationRouter } from '../../src/modules/reviews/reviews-moderation.routes.ts';
import { createReviewModerationService } from '../../src/modules/reviews/reviews-moderation.service.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from '../../src/modules/reviews/reviews.routes.ts';
import { createReviewsService } from '../../src/modules/reviews/reviews.service.ts';
import { createMenuItem, createMerchant, createUser, createVisit } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/reviews';
const adminRoot = '/api/v1/admin';
const problem = /application\/problem\+json/;
const REVIEW_BODY =
  'Excelente atención, comida fresca y abundante. Volvería sin dudarlo con amigos y familia.';

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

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
  await db.update(visits).set({ createdAt: input.createdAt }).where(eq(visits.id, visit.id));
  return { ...visit, createdAt: input.createdAt };
}

function setup() {
  const clock = new TestClock(new Date('2026-12-07T15:00:00.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const logger = { warn: vi.fn(), info: vi.fn() };
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      reviews: createReviewsRouter(
        createReviewsService({ repository: createReviewsRepository(db), now }),
        authenticate,
      ),
      reviewFlags: createReviewFlagsRouter(
        createReviewFlagsService({ repository: createReviewFlagsRepository(db), now }),
        authenticate,
      ),
      reviewModeration: createReviewModerationRouter(
        createReviewModerationService({
          repository: createReviewModerationRepository(db),
          now,
          logger,
        }),
        authenticate,
      ),
    }),
  );
  return {
    clock,
    http,
    logger,
    tokenFor: (user: { id: string; role: string; emailVerifiedAt: Date | null }) =>
      tokens.sign({
        userId: user.id,
        role: user.role as 'customer' | 'admin',
        emailVerified: user.emailVerifiedAt !== null,
      }),
    flag: (token: string, reviewId: string, body: object) =>
      http.post(`${root}/${reviewId}/flags`).auth(token, { type: 'bearer' }).send(body),
    getOwn: (token: string, reviewId: string) =>
      http.get(`${root}/${reviewId}`).auth(token, { type: 'bearer' }),
    queue: (token: string, query = '') =>
      http.get(`${adminRoot}/review-flags${query}`).auth(token, { type: 'bearer' }),
    accept: (token: string, flagId: string) =>
      http.post(`${adminRoot}/review-flags/${flagId}/accept`).auth(token, { type: 'bearer' }),
    reject: (token: string, flagId: string) =>
      http.post(`${adminRoot}/review-flags/${flagId}/reject`).auth(token, { type: 'bearer' }),
    hide: (token: string, reviewId: string, body?: object) =>
      http
        .post(`${adminRoot}/reviews/${reviewId}/hide`)
        .auth(token, { type: 'bearer' })
        .send(body ?? {}),
    restore: (token: string, reviewId: string) =>
      http.post(`${adminRoot}/reviews/${reviewId}/restore`).auth(token, { type: 'bearer' }),
  };
}

const merchantScore = async (merchantId: string) => {
  const row = await db.query.merchants.findFirst({ where: eq(merchants.id, merchantId) });
  return { scoreSum: row?.scoreSum, reviewCount: row?.reviewCount };
};
const itemScore = async (menuItemId: string) => {
  const row = await db.query.menuItems.findFirst({ where: eq(menuItems.id, menuItemId) });
  return { scoreSum: row?.scoreSum, reviewCount: row?.reviewCount };
};

async function publishReview(
  context: ReturnType<typeof setup>,
  input: {
    customerId: string;
    merchantId: string;
    staffId: string;
    itemId: string;
    overall?: number;
  },
) {
  const at = context.clock.now();
  const visit = await createVisitAt({
    customerId: input.customerId,
    merchantId: input.merchantId,
    staffId: input.staffId,
    businessDate: '2026-12-07',
    createdAt: at,
  });
  const token = await context.tokenFor({
    id: input.customerId,
    role: 'customer',
    emailVerifiedAt: at,
  });
  const created = await context.http
    .post(root)
    .auth(token, { type: 'bearer' })
    .send({
      visitId: visit.id,
      overall: input.overall ?? 4,
      food: 4,
      body: REVIEW_BODY,
      items: [{ menuItemId: input.itemId, score: 4, recommends: true, tags: [] }],
    });
  expect(created.status).toBe(201);
  return { review: reviewResponseSchema.parse(created.body), visit };
}

async function fixture(context: ReturnType<typeof setup>) {
  const merchant = await createMerchant(db, { typeSlug: 'cafe' });
  const item = await createMenuItem(db, merchant.id);
  const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
  const author = await createUser(db, { emailVerifiedAt: context.clock.now() });
  const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
  const flagger = await createUser(db, { emailVerifiedAt: context.clock.now() });
  const { review, visit } = await publishReview(context, {
    customerId: author.id,
    merchantId: merchant.id,
    staffId: staff.id,
    itemId: item.id,
  });
  return { merchant, item, staff, author, admin, flagger, review, visit };
}

describe('denunciar una reseña (RN-16)', () => {
  it('rn16 pagina por reseña y conserva todos sus motivos, con totales y visitas anuladas', async () => {
    const context = setup();
    const { admin, author, flagger, merchant, item, staff, review, visit } = await fixture(context);
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const another = await publishReview(context, {
      customerId: other.id,
      merchantId: merchant.id,
      staffId: staff.id,
      itemId: item.id,
    });
    const adminToken = await context.tokenFor(admin);
    const path = `${adminRoot}/review-moderation`;
    const get = (view: string, cursor?: string) =>
      context.http
        .get(path)
        .query({ view, limit: 1, ...(cursor && { cursor }) })
        .auth(adminToken, { type: 'bearer' });
    await context.http.get(path).query({ view: 'open' }).expect(401);
    await context.http
      .get(path)
      .query({ view: 'open' })
      .auth(await context.tokenFor(author), { type: 'bearer' })
      .expect(403);
    await context
      .flag(await context.tokenFor(flagger), review.id, { reason: 'Primer motivo' })
      .expect(201);
    context.clock.advance(1000);
    await context
      .flag(await context.tokenFor(other), review.id, { reason: 'Segundo motivo' })
      .expect(201);
    context.clock.advance(1000);
    await context
      .flag(await context.tokenFor(flagger), another.review.id, { reason: 'Otra reseña' })
      .expect(201);
    const response = await get('open').expect(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const first = adminModerationResponseSchema.parse(response.body);
    expect(first.counts).toEqual({ open: 2, hidden: 0 });
    expect(first.items[0]).toMatchObject({
      id: review.id,
      flags: [{ reason: 'Primer motivo' }, { reason: 'Segundo motivo' }],
    });
    expect(first.nextCursor).toBeTruthy();
    const second = adminModerationResponseSchema.parse(
      (await get('open', first.nextCursor ?? '').expect(200)).body,
    );
    expect(second.items.map(({ id }) => id)).toEqual([another.review.id]);
    await context.hide(adminToken, review.id).expect(204);
    await db
      .update(visits)
      .set({
        voided: true,
        voidedBy: staff.id,
        voidedAt: context.clock.now(),
        voidReason: 'Motivo de la anulación',
      })
      .where(eq(visits.id, visit.id));
    const hidden = adminModerationResponseSchema.parse((await get('hidden').expect(200)).body);
    expect(hidden.counts.hidden).toBe(1);
    expect(hidden.items[0]?.hiddenByFlag).toBe(false);
    expect(hidden.items[0]).toMatchObject({
      id: review.id,
      visitVoided: true,
      voidReason: 'Motivo de la anulación',
    });
    await context.restore(adminToken, review.id).expect(409);
    await db
      .update(reviews)
      .set({ deletedAt: context.clock.now() })
      .where(eq(reviews.id, review.id));
    const deleted = adminModerationResponseSchema.parse((await get('open').expect(200)).body);
    expect(deleted.items[0]).toMatchObject({
      id: review.id,
      deleted: true,
      title: null,
      body: null,
    });
    expect(deleted.items[0]?.flags).toHaveLength(2);
    const secondFlagId = second.items[0]?.flags[0]?.id;
    expect(secondFlagId).toBeTruthy();
    await context.accept(adminToken, secondFlagId ?? '').expect(200);
    const accepted = adminModerationResponseSchema.parse((await get('hidden').expect(200)).body);
    expect(accepted.items[0]).toMatchObject({ id: another.review.id, hiddenByFlag: true });
  });

  it('rn16 crea la denuncia y la cola la muestra con la reseña embebida en orden FIFO', async () => {
    const context = setup();
    const { merchant, admin, flagger, review } = await fixture(context);
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });

    const created = await context.flag(await context.tokenFor(flagger), review.id, {
      reason: 'Contenido ofensivo en la reseña',
    });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    const flag = reviewFlagResponseSchema.parse(created.body);
    expect(flag).toMatchObject({
      reviewId: review.id,
      status: 'open',
      reason: 'Contenido ofensivo en la reseña',
    });

    // Un dueño o empleado verificado también puede denunciar (RN-16, roles.md).
    // El reloj avanza para que el orden FIFO por createdAt sea distinguible.
    context.clock.advance(1000);
    const second = await context.flag(await context.tokenFor(other), review.id, {
      reason: 'Parece contenido inventado',
    });
    expect(second.status).toBe(201);

    const queue = await context.queue(await context.tokenFor(admin));
    expect(queue.status).toBe(200);
    const parsed = adminReviewFlagListResponseSchema.parse(queue.body);
    expect(parsed.items).toHaveLength(2);
    expect(parsed.nextCursor).toBeNull();
    const first = parsed.items[0]!;
    expect(first.review).toMatchObject({
      id: review.id,
      merchantId: merchant.id,
      merchantName: merchant.name,
      overall: 4,
      status: 'published',
    });
    expect(first.review.body).toBe(REVIEW_BODY);
    // FIFO: la primera denuncia creada aparece primero.
    expect(parsed.items[0]!.id).toBe(flag.id);
    expect(parsed.items[1]!.id).toBe(reviewFlagResponseSchema.parse(second.body).id);
  });

  it('rn16 la segunda denuncia de la misma persona responde 409 y valida el motivo', async () => {
    const context = setup();
    const { flagger, review } = await fixture(context);
    const token = await context.tokenFor(flagger);

    for (const body of [
      {},
      { reason: 'abc' },
      { reason: 'a'.repeat(501) },
      { reason: 'motivo válido', extra: true },
    ]) {
      expect((await context.flag(token, review.id, body)).status).toBe(400);
    }
    expect((await context.flag(token, review.id, { reason: 'Contenido ofensivo' })).status).toBe(
      201,
    );
    const duplicate = await context.flag(token, review.id, { reason: 'Otro motivo distinto' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.headers['content-type']).toMatch(problem);
    expect(duplicate.body).toMatchObject({ code: 'flag_already_exists' });
  });

  it('rn16 la denuncia número 11 del día responde 429 y las de otros días no cuentan', async () => {
    const context = setup();
    const { merchant, staff, flagger, item } = await fixture(context);
    // 10 denuncias del mismo usuario sobre 10 reseñas distintas, directo en la base.
    // RN-02: cada reseña semilla la escribe un cliente distinto (una visita por día).
    for (let index = 0; index < 10; index += 1) {
      const reviewer = await createUser(db, { emailVerifiedAt: context.clock.now() });
      const { review: seeded } = await publishReview(context, {
        customerId: reviewer.id,
        merchantId: merchant.id,
        staffId: staff.id,
        itemId: item.id,
      });
      await db.insert(reviewFlags).values({
        reviewId: seeded.id,
        userId: flagger.id,
        reason: 'Denuncia de prueba',
        createdAt: context.clock.now(),
      });
    }
    const { review } = await fixture(context);
    const eleventh = await context.flag(await context.tokenFor(flagger), review.id, {
      reason: 'La número once del día',
    });
    expect(eleventh.status).toBe(429);
    expect(eleventh.body).toMatchObject({ code: 'rate_limited' });

    // Las de hace más de 24 h no cuentan: al envejecer las diez, vuelve a poder denunciar.
    await db
      .update(reviewFlags)
      .set({ createdAt: new Date(context.clock.now().getTime() - 25 * 60 * 60 * 1000) })
      .where(eq(reviewFlags.userId, flagger.id));
    const { review: target } = await fixture(context);
    const afterWindow = await context.flag(await context.tokenFor(flagger), target.id, {
      reason: 'Ya pasó un día de las diez',
    });
    expect(afterWindow.status).toBe(201);
  });

  it('rn16 no se denuncian reseñas ocultas, borradas, ajenas o inexistentes y sí la propia', async () => {
    const context = setup();
    const { admin, flagger, review } = await fixture(context);
    const token = await context.tokenFor(flagger);

    expect((await context.flag(token, randomUUID(), { reason: 'motivo de prueba' })).status).toBe(
      404,
    );
    expect((await context.flag(token, 'no-es-uuid', { reason: 'motivo de prueba' })).status).toBe(
      400,
    );

    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: context.clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'x',
      })
      .where(eq(reviews.id, review.id));
    expect((await context.flag(token, review.id, { reason: 'motivo de prueba' })).status).toBe(404);

    await db
      .update(reviews)
      .set({
        status: 'published',
        hiddenAt: null,
        hiddenBy: null,
        hiddenReason: null,
        deletedAt: context.clock.now(),
      })
      .where(eq(reviews.id, review.id));
    expect((await context.flag(token, review.id, { reason: 'motivo de prueba' })).status).toBe(404);
  });

  it('rn22 y rn27 piden cliente verificado: sin sesión 401, sin verificar 403 y admin 403', async () => {
    const context = setup();
    const { review } = await fixture(context);
    const unverified = await createUser(db, { emailVerifiedAt: null });
    const adminUser = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });

    expect(
      (await context.http.post(`${root}/${review.id}/flags`).send({ reason: 'motivo de prueba' }))
        .status,
    ).toBe(401);
    expect(
      (
        await context.flag(await context.tokenFor(unverified), review.id, {
          reason: 'motivo de prueba',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await context.flag(await context.tokenFor(adminUser), review.id, {
          reason: 'motivo de prueba',
        })
      ).status,
    ).toBe(403);
  });
});

describe('cola y moderación (RN-16)', () => {
  it('la cola es solo del admin y pagina por cursor', async () => {
    const context = setup();
    const { admin, flagger, review } = await fixture(context);
    const customerToken = await context.tokenFor(flagger);

    expect((await context.queue(customerToken)).status).toBe(403);
    expect((await context.http.get(`${adminRoot}/review-flags`)).status).toBe(401);

    // Tres denuncias de tres personas para paginar de a dos.
    for (const name of ['Ana', 'Juan']) {
      const user = await createUser(db, { name, emailVerifiedAt: context.clock.now() });
      await context.flag(await context.tokenFor(user), review.id, { reason: `Motivo de ${name}` });
    }
    await context.flag(customerToken, review.id, { reason: 'Motivo final' });

    const adminToken = await context.tokenFor(admin);
    const page1 = adminReviewFlagListResponseSchema.parse(
      (await context.queue(adminToken, '?limit=2')).body,
    );
    expect(page1.items).toHaveLength(2);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = adminReviewFlagListResponseSchema.parse(
      (await context.queue(adminToken, `?limit=2&cursor=${encodeURIComponent(page1.nextCursor!)}`))
        .body,
    );
    expect(page2.items).toHaveLength(1);
    expect(page2.nextCursor).toBeNull();
    const ids = [...page1.items, ...page2.items].map((item) => item.id);
    expect(new Set(ids).size).toBe(3);

    expect((await context.queue(adminToken, '?cursor=manipulado!!')).status).toBe(400);
  });

  it('rn16 aceptar oculta la reseña, descuenta la Puntuación, resuelve todas las denuncias y el autor la ve oculta', async () => {
    const context = setup();
    const { merchant, item, author, admin, flagger, review } = await fixture(context);
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await context.flag(await context.tokenFor(flagger), review.id, {
      reason: 'Contenido ofensivo',
    });
    const secondFlag = reviewFlagResponseSchema.parse(
      (await context.flag(await context.tokenFor(other), review.id, { reason: 'Spam repetido' }))
        .body,
    );
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
    expect(await itemScore(item.id)).toEqual({ scoreSum: 4, reviewCount: 1 });

    const adminToken = await context.tokenFor(admin);
    const accepted = await context.accept(adminToken, secondFlag.id);
    expect(accepted.status).toBe(200);
    expect(acceptReviewFlagResponseSchema.parse(accepted.body)).toEqual({
      resolvedCount: 2,
      hidden: true,
    });

    const hidden = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(hidden?.status).toBe('hidden');
    expect(hidden?.hiddenBy).toBe(admin.id);
    expect(hidden?.hiddenReason).toBe('Spam repetido');
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(item.id)).toEqual({ scoreSum: 0, reviewCount: 0 });

    // Las dos denuncias quedaron aceptadas por el mismo admin en el mismo momento.
    const flags = await db.query.reviewFlags.findMany({
      where: eq(reviewFlags.reviewId, review.id),
    });
    expect(flags.every((flag) => flag.status === 'accepted' && flag.resolvedBy === admin.id)).toBe(
      true,
    );
    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'review.hidden', reviewId: review.id }),
      expect.any(String),
    );

    // El autor sigue viendo su reseña, marcada como oculta; otro usuario no la encuentra.
    const own = await context.getOwn(await context.tokenFor(author), review.id);
    expect(own.status).toBe(200);
    expect(ownReviewResponseSchema.parse(own.body).status).toBe('hidden');
    expect((await context.getOwn(await context.tokenFor(flagger), review.id)).status).toBe(404);
    expect((await context.getOwn(await context.tokenFor(admin), review.id)).status).toBe(403);

    // Resolver de nuevo cualquiera de las dos responde 409.
    expect((await context.accept(adminToken, secondFlag.id)).status).toBe(409);
  });

  it('rn16 rechazar resuelve todas las denuncias sin cambiar la reseña ni la Puntuación', async () => {
    const context = setup();
    const { merchant, admin, flagger, review } = await fixture(context);
    const flag = reviewFlagResponseSchema.parse(
      (await context.flag(await context.tokenFor(flagger), review.id, { reason: 'No me gustó' }))
        .body,
    );

    const rejected = await context.reject(await context.tokenFor(admin), flag.id);
    expect(rejected.status).toBe(200);
    expect(rejected.body).toMatchObject({ resolvedCount: 1 });

    const kept = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(kept?.status).toBe('published');
    expect(kept?.hiddenAt).toBeNull();
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
    expect(context.logger.info).not.toHaveBeenCalled();
  });

  it('rn16 aceptar sobre una reseña ya oculta resuelve las denuncias sin volver a descontar', async () => {
    const context = setup();
    const { merchant, admin, flagger, review } = await fixture(context);
    const flag = reviewFlagResponseSchema.parse(
      (
        await context.flag(await context.tokenFor(flagger), review.id, {
          reason: 'Contenido ofensivo',
        })
      ).body,
    );
    const adminToken = await context.tokenFor(admin);
    expect((await context.hide(adminToken, review.id)).status).toBe(204);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });

    const accepted = await context.accept(adminToken, flag.id);
    expect(accepted.status).toBe(200);
    expect(accepted.body).toMatchObject({ resolvedCount: 1, hidden: false });
    // La Puntuación no se descuenta dos veces.
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
  });

  it('rn16 dos aceptaciones concurrentes resuelven una sola vez y descuentan una sola vez', async () => {
    const context = setup();
    const { merchant, admin, flagger, review } = await fixture(context);
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const flagA = reviewFlagResponseSchema.parse(
      (await context.flag(await context.tokenFor(flagger), review.id, { reason: 'Motivo uno' }))
        .body,
    );
    const flagB = reviewFlagResponseSchema.parse(
      (await context.flag(await context.tokenFor(other), review.id, { reason: 'Motivo dos' })).body,
    );
    const adminToken = await context.tokenFor(admin);

    const [first, second] = await Promise.all([
      context.accept(adminToken, flagA.id),
      context.accept(adminToken, flagB.id),
    ]);
    const statuses = [first.status, second.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    const flags = await db.query.reviewFlags.findMany({
      where: eq(reviewFlags.reviewId, review.id),
    });
    expect(flags.every((flag) => flag.status === 'accepted')).toBe(true);
  });

  it('rn16 ocultar y restaurar sin denuncia ajustan la Puntuación en ambos sentidos', async () => {
    const context = setup();
    const { merchant, item, admin, review } = await fixture(context);
    const adminToken = await context.tokenFor(admin);

    const hidden = await context.hide(adminToken, review.id, { reason: 'Revisión manual' });
    expect(hidden.status).toBe(204);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(item.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    const row = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(row?.hiddenReason).toBe('Revisión manual');

    expect((await context.hide(adminToken, review.id)).status).toBe(409);

    const restored = await context.restore(adminToken, review.id);
    expect(restored.status).toBe(204);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
    expect(await itemScore(item.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
    const clean = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(clean?.status).toBe('published');
    expect(clean?.hiddenBy).toBeNull();
    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'review.restored', reviewId: review.id }),
      expect.any(String),
    );

    expect((await context.restore(adminToken, review.id)).status).toBe(409);
  });

  it('rn16 no se restaura una reseña de visita anulada ni una borrada, y sí cualquiera aunque el comercio esté desactivado', async () => {
    const context = setup();
    const { merchant, admin, review, visit } = await fixture(context);
    const adminToken = await context.tokenFor(admin);

    // Visita anulada: no se restaura.
    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: context.clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'x',
      })
      .where(eq(reviews.id, review.id));
    await db
      .update(visits)
      .set({ voided: true, voidedBy: admin.id, voidedAt: context.clock.now() })
      .where(eq(visits.id, visit.id));
    const voided = await context.restore(adminToken, review.id);
    expect(voided.status).toBe(409);
    expect(voided.body).toMatchObject({ code: 'review_not_restorable' });

    // Comercio desactivado: moderar no es operar, se restaura igual.
    await db
      .update(visits)
      .set({ voided: false, voidedBy: null, voidedAt: null })
      .where(eq(visits.id, visit.id));
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    expect((await context.restore(adminToken, review.id)).status).toBe(204);

    // Borrada: ni ocultar ni restaurar la encuentran.
    await db
      .update(reviews)
      .set({ deletedAt: context.clock.now() })
      .where(eq(reviews.id, review.id));
    expect((await context.hide(adminToken, review.id)).status).toBe(404);
    expect((await context.restore(adminToken, review.id)).status).toBe(404);
  });

  it('la moderación es solo del admin: cliente 403 y sin sesión 401', async () => {
    const context = setup();
    const { admin, flagger, review } = await fixture(context);
    const flag = reviewFlagResponseSchema.parse(
      (
        await context.flag(await context.tokenFor(flagger), review.id, {
          reason: 'Motivo de prueba',
        })
      ).body,
    );
    const customerToken = await context.tokenFor(flagger);

    for (const act of [
      () => context.accept(customerToken, flag.id),
      () => context.reject(customerToken, flag.id),
      () => context.hide(customerToken, review.id),
      () => context.restore(customerToken, review.id),
    ]) {
      expect((await act()).status).toBe(403);
    }
    expect((await context.http.post(`${adminRoot}/review-flags/${flag.id}/accept`)).status).toBe(
      401,
    );
    // El admin sí puede.
    expect((await context.reject(await context.tokenFor(admin), flag.id)).status).toBe(200);
  });
});
