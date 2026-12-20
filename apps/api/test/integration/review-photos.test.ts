import { randomUUID } from 'node:crypto';
import {
  photoUploadResponseSchema,
  publicReviewListResponseSchema,
  reviewPhotoResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantTypes,
  reviewMenuItems,
  reviewPhotos,
  reviews,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import {
  createImageStorage,
  isImageContentType,
  MAX_IMAGE_BYTES,
  type ImageStorage,
} from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { ApiError } from '../../src/middlewares/problem.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createPublicReviewsRepository } from '../../src/modules/reviews/reviews-public.repository.ts';
import { createPublicReviewsRouter } from '../../src/modules/reviews/reviews-public.routes.ts';
import { createPublicReviewsService } from '../../src/modules/reviews/reviews-public.service.ts';
import { createReviewPhotosRepository } from '../../src/modules/reviews/reviews-photos.repository.ts';
import { createReviewPhotosRouter } from '../../src/modules/reviews/reviews-photos.routes.ts';
import { createReviewPhotosService } from '../../src/modules/reviews/reviews-photos.service.ts';
import {
  createMerchant,
  createMerchantMember,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';
import { redactedReview } from './redacted-columns.ts';

const db = createDb(inject('databaseUrl'));
const PUBLIC_BASE = 'https://storage.example.test/object/public/images';
const problem = /application\/problem\+json/;
const REVIEW_BODY =
  'El café estaba bien preparado, el salón era tranquilo y nos atendieron enseguida. Volvería.';
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

// Storage en memoria con el mismo contrato que el adaptador de Supabase (#34).
function createFakeStorage() {
  const objects = new Map<string, { size: number; contentType: string }>();
  const removed: string[] = [];
  const storage: ImageStorage = {
    createSignedUpload({ folder, ownerId, contentType }) {
      const extension = EXTENSIONS[contentType];
      if (!extension) {
        return Promise.reject(new ApiError(400, 'unsupported_image_type', 'Tipo no permitido'));
      }
      const path = `${folder}/${ownerId}/${randomUUID()}.${extension}`;
      return Promise.resolve({
        path,
        uploadUrl: `https://storage.example.test/upload/${path}`,
        token: 'tok',
      });
    },
    getUploadedObject: (path) => Promise.resolve(objects.get(path) ?? null),
    async verifyUploadedImage(path) {
      const uploaded = objects.get(path);
      if (
        uploaded &&
        uploaded.size <= MAX_IMAGE_BYTES &&
        isImageContentType(uploaded.contentType)
      ) {
        return { size: uploaded.size, contentType: uploaded.contentType };
      }
      if (uploaded) await storage.remove([path]);
      throw new ApiError(400, 'invalid_image', 'La imagen no es válida');
    },
    remove(paths) {
      for (const path of paths) {
        objects.delete(path);
        removed.push(path);
      }
      return Promise.resolve();
    },
    publicUrl: (path) => `${PUBLIC_BASE}/${path}`,
  };
  const upload = (path: string, size = 200_000, contentType = 'image/jpeg') =>
    objects.set(path, { size, contentType });
  return { storage, objects, removed, upload };
}

function setup(options: { storage?: ImageStorage } = {}) {
  const clock = new TestClock(new Date('2026-12-07T15:00:00.000Z'));
  const now = () => clock.now();
  const fake = createFakeStorage();
  const storage = options.storage ?? fake.storage;
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const rateLimits = createAccountRateLimits({ now: () => clock.now().getTime() });
  const logger = { warn: vi.fn() };
  const router = createReviewPhotosRouter(
    createReviewPhotosService({
      repository: createReviewPhotosRepository(db),
      storage,
      consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
      logger,
      now,
    }),
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      reviewPhotos: router,
      publicReviews: createPublicReviewsRouter(
        createPublicReviewsService({ repository: createPublicReviewsRepository(db), storage }),
      ),
    }),
  );
  const tokenFor = (user: typeof users.$inferSelect) =>
    tokens.sign({ userId: user.id, role: user.role, emailVerified: user.emailVerifiedAt !== null });
  return { clock, http, fake, rateLimits, logger, tokenFor };
}

type Context = ReturnType<typeof setup>;

async function createReview(
  context: Context,
  overrides: Partial<typeof reviews.$inferInsert> = {},
) {
  const merchant = await createMerchant(db, { typeSlug: 'cafe' });
  const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
  await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
  const author = await createUser(db, { emailVerifiedAt: context.clock.now(), name: 'Ana Pérez' });
  const visit = await createVisit(db, {
    customerId: author.id,
    merchantId: merchant.id,
    staffId: staff.id,
    businessDate: '2026-12-07',
    clock: context.clock,
  });
  const [review] = await db
    .insert(reviews)
    .values({
      visitId: visit.id,
      customerId: author.id,
      merchantId: merchant.id,
      overall: 5,
      body: REVIEW_BODY,
      createdAt: context.clock.now(),
      ...overrides,
      ...redactedReview({ body: REVIEW_BODY, ...overrides }),
    })
    .returning();
  if (!review) throw new Error('Falta la reseña de prueba');
  // La reseña pública exige al menos un plato reseñado.
  await db.insert(reviewMenuItems).values({
    reviewId: review.id,
    merchantId: merchant.id,
    customName: 'Café con leche',
    customNameRedacted: 'Café con leche',
    score: 5,
    recommends: true,
  });
  return { review, author, merchant, staff, token: await context.tokenFor(author) };
}

const photosPath = (reviewId: string) => `/api/v1/reviews/${reviewId}/photos`;

async function signUpload(context: Context, reviewId: string, token: string) {
  const response = await context.http
    .post(`${photosPath(reviewId)}/upload-url`)
    .set('Authorization', `Bearer ${token}`)
    .send({ contentType: 'image/jpeg' });
  return response;
}

async function addPhoto(context: Context, reviewId: string, token: string) {
  const signed = await signUpload(context, reviewId, token).then((res) => {
    expect(res.status).toBe(201);
    return photoUploadResponseSchema.parse(res.body);
  });
  context.fake.upload(signed.path);
  const confirmed = await context.http
    .post(photosPath(reviewId))
    .set('Authorization', `Bearer ${token}`)
    .send({ path: signed.path })
    .expect(201);
  return { path: signed.path, photo: reviewPhotoResponseSchema.parse(confirmed.body) };
}

const storedPhotos = (reviewId: string) =>
  db
    .select({ path: reviewPhotos.url, sortOrder: reviewPhotos.sortOrder })
    .from(reviewPhotos)
    .where(eq(reviewPhotos.reviewId, reviewId))
    .orderBy(reviewPhotos.sortOrder);

describe('fotos de reseñas (RN-17)', () => {
  it('rn17 el autor sube hasta 3 fotos, se ven en la reseña pública y una quitada libera su lugar', async () => {
    const context = setup();
    const { review, merchant, token } = await createReview(context);

    const first = await addPhoto(context, review.id, token);
    const second = await addPhoto(context, review.id, token);
    const third = await addPhoto(context, review.id, token);
    expect([first, second, third].map(({ photo }) => photo.sortOrder)).toEqual([0, 1, 2]);
    expect(first.photo.url).toBe(`${PUBLIC_BASE}/${first.path}`);
    expect(await storedPhotos(review.id)).toEqual([
      { path: first.path, sortOrder: 0 },
      { path: second.path, sortOrder: 1 },
      { path: third.path, sortOrder: 2 },
    ]);

    const publicPage = await context.http
      .get(`/api/v1/merchants/${merchant.slug}/reviews`)
      .expect(200);
    const [publicReview] = publicReviewListResponseSchema.parse(publicPage.body).items;
    expect(publicReview?.photos.map((photo) => photo.url)).toEqual(
      [first, second, third].map(({ path }) => `${PUBLIC_BASE}/${path}`),
    );

    await context.http
      .delete(`${photosPath(review.id)}/${second.photo.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect(context.fake.removed).toContain(second.path);
    const replacement = await addPhoto(context, review.id, token);
    expect(replacement.photo.sortOrder).toBe(1);
  });

  it('rn17 con 3 fotos rechaza firmar y confirmar otra, y borra lo que se subió de más', async () => {
    const context = setup();
    const { review, token } = await createReview(context);
    const extraSigned = photoUploadResponseSchema.parse(
      (await signUpload(context, review.id, token)).body,
    );
    for (let index = 0; index < 3; index += 1) await addPhoto(context, review.id, token);

    const signed = await signUpload(context, review.id, token);
    expect(signed.status).toBe(409);
    expect(signed.body).toMatchObject({ code: 'review_photo_limit' });

    context.fake.upload(extraSigned.path);
    const confirmed = await context.http
      .post(photosPath(review.id))
      .set('Authorization', `Bearer ${token}`)
      .send({ path: extraSigned.path })
      .expect(409)
      .expect('Content-Type', problem);
    expect(confirmed.body).toMatchObject({ code: 'review_photo_limit' });
    expect(context.fake.objects.has(extraSigned.path)).toBe(false);
    expect(await storedPhotos(review.id)).toHaveLength(3);
  });

  it('rn17 dos confirms simultáneos de la cuarta foto: gana uno y el otro se borra', async () => {
    const context = setup();
    const { review, token } = await createReview(context);
    await addPhoto(context, review.id, token);
    await addPhoto(context, review.id, token);
    const signedA = photoUploadResponseSchema.parse(
      (await signUpload(context, review.id, token)).body,
    );
    const signedB = photoUploadResponseSchema.parse(
      (await signUpload(context, review.id, token)).body,
    );
    context.fake.upload(signedA.path);
    context.fake.upload(signedB.path);

    const responses = await Promise.all(
      [signedA.path, signedB.path].map((path) =>
        context.http
          .post(photosPath(review.id))
          .set('Authorization', `Bearer ${token}`)
          .send({ path }),
      ),
    );
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await storedPhotos(review.id)).toHaveLength(3);
    const loser = responses[0]?.status === 409 ? signedA.path : signedB.path;
    expect(context.fake.objects.has(loser)).toBe(false);
  });

  it('rn17 confirmar dos veces la misma ruta no duplica la foto', async () => {
    const context = setup();
    const { review, token } = await createReview(context);
    const { path, photo } = await addPhoto(context, review.id, token);
    const again = await context.http
      .post(photosPath(review.id))
      .set('Authorization', `Bearer ${token}`)
      .send({ path })
      .expect(200);
    expect(reviewPhotoResponseSchema.parse(again.body)).toEqual(photo);
    expect(await storedPhotos(review.id)).toHaveLength(1);
  });

  it('rn17 rechaza rutas ajenas o armadas a mano y archivos inválidos', async () => {
    const context = setup();
    const { review, token } = await createReview(context);
    const other = await createReview(context);
    const otherPath = `reviews/${other.review.id}/${randomUUID()}.jpg`;
    context.fake.upload(otherPath);

    for (const path of [
      otherPath,
      `avatars/${review.customerId}/${randomUUID()}.jpg`,
      `reviews/${review.id}/foto.jpg`,
      `https://evil.example/reviews/${review.id}/${randomUUID()}.jpg`,
    ]) {
      const response = await context.http
        .post(photosPath(review.id))
        .set('Authorization', `Bearer ${token}`)
        .send({ path })
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body, path).toMatchObject({ code: 'invalid_photo_path' });
    }
    // El archivo de la otra reseña no se toca.
    expect(context.fake.objects.has(otherPath)).toBe(true);

    for (const [size, contentType] of [
      [MAX_IMAGE_BYTES + 1, 'image/jpeg'],
      [1000, 'image/gif'],
    ] as const) {
      const path = `reviews/${review.id}/${randomUUID()}.jpg`;
      context.fake.upload(path, size, contentType);
      const response = await context.http
        .post(photosPath(review.id))
        .set('Authorization', `Bearer ${token}`)
        .send({ path })
        .expect(400);
      expect(response.body).toMatchObject({ code: 'invalid_image' });
      expect(context.fake.objects.has(path)).toBe(false);
    }
    expect(await storedPhotos(review.id)).toEqual([]);
  });

  it('rn13 fuera de las 48 h, con la reseña oculta o borrada no se pueden cambiar las fotos', async () => {
    const context = setup();
    const late = await createReview(context, {
      createdAt: new Date(context.clock.now().getTime() - 48 * 60 * 60 * 1000 - 1000),
    });
    const moderator = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    const hidden = await createReview(context, {
      status: 'hidden',
      hiddenAt: context.clock.now(),
      hiddenBy: moderator.id,
      hiddenReason: 'Contenido ofensivo',
    });
    const deleted = await createReview(context, { deletedAt: context.clock.now() });
    for (const { review, token } of [late, hidden, deleted]) {
      const response = await signUpload(context, review.id, token);
      expect(response.status).toBe(409);
      expect(response.body).toMatchObject({ code: 'review_not_editable' });
    }

    const editable = await createReview(context);
    const { photo } = await addPhoto(context, editable.review.id, editable.token);
    context.clock.set(new Date(context.clock.now().getTime() + 48 * 60 * 60 * 1000 + 1000));
    const token = await context.tokenFor(editable.author);
    await context.http
      .delete(`${photosPath(editable.review.id)}/${photo.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(409);
  });

  it('rn17 solo el autor: sin sesión 401, admin 403, otro cliente y el personal del comercio 404', async () => {
    const context = setup();
    const { review, staff, token } = await createReview(context);
    const { photo } = await addPhoto(context, review.id, token);

    await context.http
      .post(`${photosPath(review.id)}/upload-url`)
      .send({ contentType: 'image/jpeg' })
      .expect(401)
      .expect('Content-Type', problem);
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    expect((await signUpload(context, review.id, await context.tokenFor(admin))).status).toBe(403);
    const unverified = await createUser(db);
    expect((await signUpload(context, review.id, await context.tokenFor(unverified))).status).toBe(
      403,
    );

    const stranger = await createUser(db, { emailVerifiedAt: context.clock.now() });
    for (const user of [stranger, staff]) {
      const otherToken = await context.tokenFor(user);
      expect((await signUpload(context, review.id, otherToken)).status).toBe(404);
      await context.http
        .delete(`${photosPath(review.id)}/${photo.id}`)
        .set('Authorization', `Bearer ${otherToken}`)
        .expect(404);
    }
    // Una foto de otra reseña del mismo autor no se quita por esta ruta.
    const other = await createReview(context);
    await context.http
      .delete(`${photosPath(other.review.id)}/${photo.id}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);
    expect(await storedPhotos(review.id)).toHaveLength(1);

    await context.http
      .post(`/api/v1/reviews/no-es-uuid/photos/upload-url`)
      .set('Authorization', `Bearer ${token}`)
      .send({ contentType: 'image/jpeg' })
      .expect(400);
  });

  it('rnf08 la subida 21 del día responde 429 y el cupo se comparte con el avatar', async () => {
    const context = setup();
    const { review, author, token } = await createReview(context);
    for (let index = 0; index < 19; index += 1) context.rateLimits.consumePhotoUpload(author.id);
    expect((await signUpload(context, review.id, token)).status).toBe(201);
    const limited = await signUpload(context, review.id, token);
    expect(limited.status).toBe(429);
    expect(limited.headers['retry-after']).toBeDefined();
  });

  it('sin Storage configurado firmar y confirmar dan 503, y quitar una foto igual responde 204', async () => {
    const context = setup({ storage: createImageStorage(null) });
    const { review, token } = await createReview(context);
    expect((await signUpload(context, review.id, token)).status).toBe(503);
    const path = `reviews/${review.id}/${randomUUID()}.jpg`;
    await context.http
      .post(photosPath(review.id))
      .set('Authorization', `Bearer ${token}`)
      .send({ path })
      .expect(503);

    const [photo] = await db
      .insert(reviewPhotos)
      .values({ reviewId: review.id, url: path, sortOrder: 0 })
      .returning();
    await context.http
      .delete(`${photosPath(review.id)}/${photo?.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    expect(await storedPhotos(review.id)).toEqual([]);
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'review.photo_cleanup_failed', reviewId: review.id }),
      expect.any(String),
    );
  });
});
