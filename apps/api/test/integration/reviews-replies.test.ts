import { randomUUID } from 'node:crypto';
import {
  publicReviewListResponseSchema,
  REDACTION_VERSION,
  reviewReplyResponseSchema,
} from '@cartio/shared';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantMembers,
  merchantTypes,
  merchants,
  reviewReplies,
  reviews,
  users,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createPublicReviewsRepository } from '../../src/modules/reviews/reviews-public.repository.ts';
import { createPublicReviewsRouter } from '../../src/modules/reviews/reviews-public.routes.ts';
import { createPublicReviewsService } from '../../src/modules/reviews/reviews-public.service.ts';
import { createReviewRepliesRepository } from '../../src/modules/reviews/reviews-replies.repository.ts';
import { createReviewRepliesRouter } from '../../src/modules/reviews/reviews-replies.routes.ts';
import { createReviewRepliesService } from '../../src/modules/reviews/reviews-replies.service.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from '../../src/modules/reviews/reviews.routes.ts';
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
const reviewsRoot = '/api/v1/reviews';
const problem = /application\/problem\+json/;
const REVIEW_BODY =
  'Excelente atención, comida fresca y abundante. Volvería sin dudarlo con amigos y familia.';

function expectProblem(
  res: { status: number; headers: Record<string, string | undefined>; body: unknown },
  status: number,
  code?: string,
) {
  expect(res.status).toBe(status);
  expect(res.headers['content-type']).toMatch(problem);
  if (code) expect((res.body as { code: string }).code).toBe(code);
}

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

function setup(clockStart = new Date('2026-12-08T15:00:00.000Z')) {
  const clock = new TestClock(clockStart);
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });

  const reviewsService = createReviewsService({
    repository: createReviewsRepository(db),
    now,
  });
  const repliesService = createReviewRepliesService({
    repository: createReviewRepliesRepository(db),
    now,
  });
  const publicReviewsService = createPublicReviewsService({
    repository: createPublicReviewsRepository(db),
    storage: { publicUrl: (path) => `https://storage.example.test/object/public/images/${path}` },
  });

  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      publicReviews: createPublicReviewsRouter(publicReviewsService),
      reviews: createReviewsRouter(reviewsService, authenticate),
      reviewReplies: createReviewRepliesRouter(repliesService, authenticate),
    }),
  );

  return {
    clock,
    http,
    tokenFor: (user: { id: string; role: string; emailVerifiedAt: Date | null }) =>
      tokens.sign({
        userId: user.id,
        role: user.role as 'customer' | 'admin',
        emailVerified: user.emailVerifiedAt !== null,
      }),
    postReply: (token: string, reviewId: string, body: object) =>
      http.post(`${reviewsRoot}/${reviewId}/reply`).auth(token, { type: 'bearer' }).send(body),
    patchReply: (token: string, reviewId: string, body: object) =>
      http.patch(`${reviewsRoot}/${reviewId}/reply`).auth(token, { type: 'bearer' }).send(body),
    deleteReply: (token: string, reviewId: string) =>
      http.delete(`${reviewsRoot}/${reviewId}/reply`).auth(token, { type: 'bearer' }),
    getPublicReviews: (slug: string) => http.get(`/api/v1/merchants/${slug}/reviews`),
  };
}

async function seedReviewScenario(ctx: ReturnType<typeof setup>) {
  const verifiedAt = ctx.clock.now();
  const owner = await createUser(db, {
    name: 'Dueña',
    email: 'duena@cartio.test',
    emailVerifiedAt: verifiedAt,
  });
  const staff = await createUser(db, {
    name: 'Empleado',
    email: 'empleado@cartio.test',
    emailVerifiedAt: verifiedAt,
  });
  const customer = await createUser(db, {
    name: 'Cliente',
    email: 'cliente@cartio.test',
    emailVerifiedAt: verifiedAt,
  });
  const merchant = await createMerchant(db, { name: 'Café Central' });

  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });

  const item = await createMenuItem(db, merchant.id, {
    name: 'Flat White',
  });
  const visit = await createVisit(db, {
    customerId: customer.id,
    merchantId: merchant.id,
    staffId: staff.id,
    businessDate: '2026-12-08',
    clock: ctx.clock,
  });
  await db.update(visits).set({ createdAt: ctx.clock.now() }).where(eq(visits.id, visit.id));

  const customerToken = await ctx.tokenFor(customer);
  const created = await ctx.http
    .post(reviewsRoot)
    .auth(customerToken, { type: 'bearer' })
    .send({
      visitId: visit.id,
      overall: 5,
      body: REVIEW_BODY,
      items: [{ menuItemId: item.id, score: 5, recommends: true }],
    });
  expect(created.status).toBe(201);
  const reviewId = (created.body as { id: string }).id;

  return { owner, staff, customer, merchant, reviewId };
}

describe('respuestas del dueño (integración)', () => {
  it('rn18 crea, edita sin plazo, borra y permite volver a responder reflejándose en la lectura pública', async () => {
    const ctx = setup();
    const { owner, merchant, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);

    const created = await ctx.postReply(ownerToken, reviewId, {
      body: '  ¡Muchas gracias por tu visita!  ',
    });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(reviewReplyResponseSchema.parse(created.body)).toEqual({
      reviewId,
      body: '¡Muchas gracias por tu visita!',
      createdAt: '2026-12-08T15:00:00.000Z',
      editedAt: null,
    });

    const publicAfterCreate = await ctx.getPublicReviews(merchant.slug);
    expect(publicAfterCreate.status).toBe(200);
    const parsedCreate = publicReviewListResponseSchema.parse(publicAfterCreate.body);
    expect(parsedCreate.items[0]?.reply).toEqual({
      body: '¡Muchas gracias por tu visita!',
      createdAt: '2026-12-08T15:00:00.000Z',
      editedAt: null,
    });

    // Editar 30 días después: no tiene vencimiento (RN-18).
    ctx.clock.advance(30 * 24 * 60 * 60 * 1000);
    const laterOwnerToken = await ctx.tokenFor(owner);
    const updated = await ctx.patchReply(laterOwnerToken, reviewId, {
      body: 'Te esperamos pronto con novedades',
    });
    expect(updated.status).toBe(200);
    expect(updated.headers['cache-control']).toBe('no-store');
    expect(reviewReplyResponseSchema.parse(updated.body)).toEqual({
      reviewId,
      body: 'Te esperamos pronto con novedades',
      createdAt: '2026-12-08T15:00:00.000Z',
      editedAt: '2027-01-07T15:00:00.000Z',
    });

    const publicAfterUpdate = await ctx.getPublicReviews(merchant.slug);
    expect(publicReviewListResponseSchema.parse(publicAfterUpdate.body).items[0]?.reply).toEqual({
      body: 'Te esperamos pronto con novedades',
      createdAt: '2026-12-08T15:00:00.000Z',
      editedAt: '2027-01-07T15:00:00.000Z',
    });

    const deleted = await ctx.deleteReply(laterOwnerToken, reviewId);
    expect(deleted.status).toBe(204);
    expect(deleted.headers['cache-control']).toBe('no-store');

    expectProblem(await ctx.deleteReply(laterOwnerToken, reviewId), 404, 'not_found');

    const publicAfterDelete = await ctx.getPublicReviews(merchant.slug);
    expect(publicReviewListResponseSchema.parse(publicAfterDelete.body).items[0]?.reply).toBeNull();

    // Después de borrarla, el dueño puede volver a responder.
    ctx.clock.advance(60 * 60 * 1000);
    const recreated = await ctx.postReply(await ctx.tokenFor(owner), reviewId, {
      body: 'Nueva respuesta',
    });
    expect(recreated.status).toBe(201);
    expect(reviewReplyResponseSchema.parse(recreated.body)).toEqual({
      reviewId,
      body: 'Nueva respuesta',
      createdAt: '2027-01-07T16:00:00.000Z',
      editedAt: null,
    });
  });

  it('rn42 anonimiza la respuesta al crearla y al editarla, y el dueño recibe la versión anonimizada', async () => {
    const ctx = setup();
    const { owner, merchant, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);
    const stored = async () => {
      const [row] = await db
        .select()
        .from(reviewReplies)
        .where(eq(reviewReplies.reviewId, reviewId));
      if (!row) throw new Error('Falta la respuesta');
      return row;
    };

    const created = await ctx.postReply(ownerToken, reviewId, {
      body: 'Gracias por venir a Café Central, llamanos al 11-5555-1234',
    });
    expect(created.status).toBe(201);
    expect(reviewReplyResponseSchema.parse(created.body).body).toBe(
      'Gracias por venir a Café Central, llamanos al [teléfono]',
    );
    expect(await stored()).toMatchObject({
      body: 'Gracias por venir a Café Central, llamanos al 11-5555-1234',
      bodyRedacted: 'Gracias por venir a Café Central, llamanos al [teléfono]',
      redactionVersion: REDACTION_VERSION,
    });

    const updated = await ctx.patchReply(ownerToken, reviewId, {
      body: 'Escribinos a hola@cafecentral.com.ar',
    });
    expect(updated.status).toBe(200);
    expect(reviewReplyResponseSchema.parse(updated.body).body).toBe('Escribinos a [email]');
    expect((await stored()).bodyRedacted).toBe('Escribinos a [email]');

    const publicList = publicReviewListResponseSchema.parse(
      (await ctx.getPublicReviews(merchant.slug)).body,
    );
    expect(publicList.items[0]?.reply?.body).toBe('Escribinos a [email]');
  });

  it('rn18 rechaza una segunda respuesta (también en paralelo) con 409', async () => {
    const ctx = setup();
    const { owner, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);

    const responses = await Promise.all([
      ctx.postReply(ownerToken, reviewId, { body: 'Respuesta A' }),
      ctx.postReply(ownerToken, reviewId, { body: 'Respuesta B' }),
    ]);
    const winner = responses.find((res) => res.status === 201);
    const loser = responses.find((res) => res.status === 409);
    expect(winner).toBeDefined();
    expect(loser).toBeDefined();
    expectProblem(loser!, 409, 'review_reply_already_exists');

    const rows = await db
      .select({ reviewId: reviewReplies.reviewId, body: reviewReplies.body })
      .from(reviewReplies)
      .where(eq(reviewReplies.reviewId, reviewId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.body).toBe((winner!.body as { body: string }).body);

    expectProblem(
      await ctx.postReply(ownerToken, reviewId, { body: 'Respuesta C' }),
      409,
      'review_reply_already_exists',
    );
  });

  it('rn18, rn22, rn23, rn24 y rn27 validan permisos, anti-enumeración y comercio desactivado en POST, PATCH y DELETE', async () => {
    const ctx = setup();
    const { owner, staff, customer, merchant, reviewId } = await seedReviewScenario(ctx);
    const unverifiedOwner = await createUser(db, {
      name: 'Dueña sin verificar',
      email: 'sin@cartio.test',
      emailVerifiedAt: null,
    });
    const unverifiedMerchant = await createMerchant(db, { name: 'Café Sin Verificar' });
    await createMerchantMember(db, unverifiedMerchant.id, {
      userId: unverifiedOwner.id,
      role: 'owner',
    });

    const admin = await createUser(db, {
      name: 'Admin',
      email: 'admin@cartio.test',
      role: 'admin',
      emailVerifiedAt: ctx.clock.now(),
    });
    const otherOwner = await createUser(db, {
      name: 'Otro dueño',
      email: 'otro@cartio.test',
      emailVerifiedAt: ctx.clock.now(),
    });
    const otherMerchant = await createMerchant(db, { name: 'Otro Café' });
    await createMerchantMember(db, otherMerchant.id, {
      userId: otherOwner.id,
      role: 'owner',
    });

    const ownerToken = await ctx.tokenFor(owner);
    const staffToken = await ctx.tokenFor(staff);
    const unverifiedToken = await ctx.tokenFor(unverifiedOwner);
    const adminToken = await ctx.tokenFor(admin);
    const customerToken = await ctx.tokenFor(customer);
    const otherOwnerToken = await ctx.tokenFor(otherOwner);

    // PATCH sin respuesta previa -> 404.
    expectProblem(
      await ctx.patchReply(ownerToken, reviewId, { body: 'Sin previa' }),
      404,
      'not_found',
    );

    // 401 sin sesión en los tres métodos.
    expectProblem(
      await ctx.http.post(`${reviewsRoot}/${reviewId}/reply`).send({ body: 'Hola' }),
      401,
      'unauthenticated',
    );
    expectProblem(
      await ctx.http.patch(`${reviewsRoot}/${reviewId}/reply`).send({ body: 'Hola' }),
      401,
      'unauthenticated',
    );
    expectProblem(
      await ctx.http.delete(`${reviewsRoot}/${reviewId}/reply`),
      401,
      'unauthenticated',
    );

    // 403 para dueño real sin verificar (RN-22) y admin (RN-27) en los tres métodos.
    for (const token of [unverifiedToken, adminToken]) {
      expectProblem(await ctx.postReply(token, reviewId, { body: 'Hola' }), 403, 'forbidden');
      expectProblem(await ctx.patchReply(token, reviewId, { body: 'Hola' }), 403, 'forbidden');
      expectProblem(await ctx.deleteReply(token, reviewId), 403, 'forbidden');
    }

    // 403 para empleado (RN-18) sin respuesta y con respuesta creada por el dueño.
    expectProblem(await ctx.postReply(staffToken, reviewId, { body: 'Hola' }), 403, 'forbidden');
    await ctx.postReply(ownerToken, reviewId, { body: 'Del dueño' });
    expectProblem(
      await ctx.patchReply(staffToken, reviewId, { body: 'Editado' }),
      403,
      'forbidden',
    );
    expectProblem(await ctx.deleteReply(staffToken, reviewId), 403, 'forbidden');

    // 404 para terceros (autor, dueño de otro comercio) e inexistente en los tres métodos.
    for (const [token, targetId] of [
      [customerToken, reviewId],
      [otherOwnerToken, reviewId],
      [ownerToken, randomUUID()],
    ] as const) {
      expectProblem(await ctx.postReply(token, targetId, { body: 'Ajeno' }), 404, 'not_found');
      expectProblem(await ctx.patchReply(token, targetId, { body: 'Ajeno' }), 404, 'not_found');
      expectProblem(await ctx.deleteReply(token, targetId), 404, 'not_found');
    }

    // RN-24: comercio desactivado responde 404 en los tres métodos.
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    expectProblem(
      await ctx.postReply(ownerToken, reviewId, { body: 'Inactivo' }),
      404,
      'not_found',
    );
    expectProblem(
      await ctx.patchReply(ownerToken, reviewId, { body: 'Inactivo' }),
      404,
      'not_found',
    );
    expectProblem(await ctx.deleteReply(ownerToken, reviewId), 404, 'not_found');

    // RN-23: usuario dado de baja responde 401 en los tres métodos.
    await db.update(users).set({ deactivatedAt: ctx.clock.now() }).where(eq(users.id, owner.id));
    expectProblem(
      await ctx.postReply(ownerToken, reviewId, { body: 'Baja' }),
      401,
      'unauthenticated',
    );
    expectProblem(
      await ctx.patchReply(ownerToken, reviewId, { body: 'Baja' }),
      401,
      'unauthenticated',
    );
    expectProblem(await ctx.deleteReply(ownerToken, reviewId), 401, 'unauthenticated');
  });

  it('rn13 y rn18 ocultan la respuesta si se borra la reseña y devuelven 404 al operar sobre ella', async () => {
    const ctx = setup();
    const { owner, customer, merchant, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);
    const customerToken = await ctx.tokenFor(customer);

    await ctx.postReply(ownerToken, reviewId, { body: 'Respuesta antes de borrar' });
    const deletedReview = await ctx.http
      .delete(`${reviewsRoot}/${reviewId}`)
      .auth(customerToken, { type: 'bearer' });
    expect(deletedReview.status).toBe(204);

    const publicAfterReviewDelete = await ctx.getPublicReviews(merchant.slug);
    expect(publicReviewListResponseSchema.parse(publicAfterReviewDelete.body).items).toHaveLength(
      0,
    );

    expectProblem(await ctx.postReply(ownerToken, reviewId, { body: 'Hola' }), 404, 'not_found');
    expectProblem(await ctx.patchReply(ownerToken, reviewId, { body: 'Hola' }), 404, 'not_found');
    expectProblem(await ctx.deleteReply(ownerToken, reviewId), 404, 'not_found');
  });

  it('rn18 sobre reseña oculta rechaza crear y editar con 409, deja borrar y oculta la respuesta al público', async () => {
    const ctx = setup();
    const { owner, merchant, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);

    await ctx.postReply(ownerToken, reviewId, { body: 'Respuesta inicial' });

    await db
      .update(reviews)
      .set({ status: 'hidden', hiddenAt: ctx.clock.now(), hiddenBy: owner.id })
      .where(eq(reviews.id, reviewId));

    const publicWhileHidden = await ctx.getPublicReviews(merchant.slug);
    expect(publicReviewListResponseSchema.parse(publicWhileHidden.body).items).toHaveLength(0);

    expectProblem(
      await ctx.patchReply(ownerToken, reviewId, { body: 'Cambio' }),
      409,
      'review_not_published',
    );

    const deleteHidden = await ctx.deleteReply(ownerToken, reviewId);
    expect(deleteHidden.status).toBe(204);

    expectProblem(
      await ctx.postReply(ownerToken, reviewId, { body: 'Nueva' }),
      409,
      'review_not_published',
    );
  });

  it('rn20 permite al nuevo dueño editar y borrar tras transferir el comercio y actualiza user_id', async () => {
    const ctx = setup();
    const { owner, merchant, reviewId } = await seedReviewScenario(ctx);
    const newOwner = await createUser(db, {
      name: 'Nuevo dueño',
      email: 'nuevo@cartio.test',
      emailVerifiedAt: ctx.clock.now(),
    });
    const ownerToken = await ctx.tokenFor(owner);
    const newOwnerToken = await ctx.tokenFor(newOwner);

    await ctx.postReply(ownerToken, reviewId, { body: 'Respuesta original' });

    await db
      .delete(merchantMembers)
      .where(
        and(eq(merchantMembers.merchantId, merchant.id), eq(merchantMembers.userId, owner.id)),
      );
    await createMerchantMember(db, merchant.id, { userId: newOwner.id, role: 'owner' });

    expectProblem(
      await ctx.patchReply(ownerToken, reviewId, { body: 'Ex dueño' }),
      404,
      'not_found',
    );

    const editedByNewOwner = await ctx.patchReply(newOwnerToken, reviewId, {
      body: 'Editada por el nuevo dueño',
    });
    expect(editedByNewOwner.status).toBe(200);
    expect((editedByNewOwner.body as { body: string }).body).toBe('Editada por el nuevo dueño');

    const [storedReply] = await db
      .select({ userId: reviewReplies.userId })
      .from(reviewReplies)
      .where(eq(reviewReplies.reviewId, reviewId));
    expect(storedReply?.userId).toBe(newOwner.id);

    expect((await ctx.deleteReply(newOwnerToken, reviewId)).status).toBe(204);
  });

  it('valida el cuerpo y el parámetro reviewId con 400 en POST, PATCH y DELETE', async () => {
    const ctx = setup();
    const { owner, reviewId } = await seedReviewScenario(ctx);
    const ownerToken = await ctx.tokenFor(owner);

    expectProblem(
      await ctx.postReply(ownerToken, 'no-es-uuid', { body: 'Hola' }),
      400,
      'validation_failed',
    );
    expectProblem(
      await ctx.patchReply(ownerToken, 'no-es-uuid', { body: 'Hola' }),
      400,
      'validation_failed',
    );
    expectProblem(await ctx.deleteReply(ownerToken, 'no-es-uuid'), 400, 'validation_failed');

    for (const invalidBody of [
      { body: '   ' },
      { body: 'a'.repeat(1001) },
      { body: 'Hola', extra: true },
    ]) {
      expectProblem(
        await ctx.postReply(ownerToken, reviewId, invalidBody),
        400,
        'validation_failed',
      );
      expectProblem(
        await ctx.patchReply(ownerToken, reviewId, invalidBody),
        400,
        'validation_failed',
      );
    }
  });
});
