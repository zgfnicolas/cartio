import { randomUUID } from 'node:crypto';
import { reviewResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchantTypes,
  merchants,
  reviewPhotos,
  reviews,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import {
  isImageContentType,
  MAX_IMAGE_BYTES,
  type ImageStorage,
} from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { ApiError } from '../../src/middlewares/problem.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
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
const root = '/api/v1/reviews';
const problem = /application\/problem\+json/;
const REVIEW_BODY =
  'Excelente atención, comida fresca y abundante. Volvería sin dudarlo con amigos y familia.';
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
function createFakeStorage(options: { failRemove?: boolean } = {}) {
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
    verifyUploadedImage(path) {
      const uploaded = objects.get(path);
      if (
        uploaded &&
        uploaded.size <= MAX_IMAGE_BYTES &&
        isImageContentType(uploaded.contentType)
      ) {
        return Promise.resolve({ size: uploaded.size, contentType: uploaded.contentType });
      }
      return Promise.reject(new ApiError(400, 'invalid_image', 'La imagen no es válida'));
    },
    remove(paths) {
      if (options.failRemove) return Promise.reject(new Error('storage caído'));
      for (const path of paths) {
        objects.delete(path);
        removed.push(path);
      }
      return Promise.resolve();
    },
    publicUrl: (path) => `https://storage.example.test/object/public/images/${path}`,
  };
  const upload = (path: string, size = 200_000, contentType = 'image/jpeg') =>
    objects.set(path, { size, contentType });
  return { storage, objects, removed, upload };
}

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

function setup(options: { clockStart?: Date; storage?: ImageStorage } = {}) {
  const clock = new TestClock(options.clockStart ?? new Date('2026-12-06T15:00:00.000Z'));
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const fake = createFakeStorage();
  const storage = options.storage ?? fake.storage;
  const logger = { warn: vi.fn(), info: vi.fn() };
  const service = createReviewsService({
    repository: createReviewsRepository(db),
    now,
    storage,
    logger,
  });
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
    fake,
    logger,
    tokenFor: (user: { id: string; role: string; emailVerifiedAt: Date | null }) =>
      tokens.sign({
        userId: user.id,
        role: user.role as 'customer' | 'admin',
        emailVerified: user.emailVerifiedAt !== null,
      }),
    postReview: (token: string, body: object) =>
      http.post(root).auth(token, { type: 'bearer' }).send(body),
    patchReview: (token: string, reviewId: string, body: object) =>
      http.patch(`${root}/${reviewId}`).auth(token, { type: 'bearer' }).send(body),
    deleteReview: (token: string, reviewId: string) =>
      http.delete(`${root}/${reviewId}`).auth(token, { type: 'bearer' }),
  };
}

async function createMenuItems(merchantId: string, count: number) {
  const [category] = await db
    .insert(menuCategories)
    .values({ merchantId, name: `Platos ${randomUUID()}` })
    .returning();
  if (!category) throw new Error('No se pudo crear la categoría de prueba');
  const created = [];
  for (let index = 0; index < count; index += 1) {
    const [item] = await db
      .insert(menuItems)
      .values({
        merchantId,
        categoryId: category.id,
        name: `Plato ${randomUUID()}`,
        priceCents: 1500,
      })
      .returning();
    if (!item) throw new Error('No se pudo crear el plato de prueba');
    created.push(item);
  }
  return created;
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
    items: { menuItemId: string; score: number }[];
    overall?: number;
    publishedAt?: Date;
  },
) {
  const publishedAt = input.publishedAt ?? context.clock.now();
  context.clock.set(publishedAt);
  const visit = await createVisitAt({
    customerId: input.customerId,
    merchantId: input.merchantId,
    staffId: input.staffId,
    businessDate: '2026-12-06',
    createdAt: publishedAt,
  });
  const token = await context.tokenFor({
    id: input.customerId,
    role: 'customer',
    emailVerifiedAt: publishedAt,
  });
  const created = await context.postReview(token, {
    visitId: visit.id,
    overall: input.overall ?? 4,
    food: 4,
    body: REVIEW_BODY,
    items: input.items.map((item) => ({
      menuItemId: item.menuItemId,
      score: item.score,
      recommends: true,
      tags: [],
    })),
  });
  expect(created.status).toBe(201);
  return { review: reviewResponseSchema.parse(created.body), visit };
}

describe('edición de reseñas (HU-12, RN-13, RN-14)', () => {
  it('rn13 y rn14 editan contenido y productos, responden la reseña y ajustan solo las diferencias', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const [itemA, itemB, itemC] = await createMenuItems(merchant.id, 3);
    if (!itemA || !itemB || !itemC) throw new Error('Faltan platos de prueba');
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });

    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [
        { menuItemId: itemA.id, score: 5 },
        { menuItemId: itemB.id, score: 3 },
      ],
    });
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
    expect(await itemScore(itemA.id)).toEqual({ scoreSum: 5, reviewCount: 1 });
    expect(await itemScore(itemB.id)).toEqual({ scoreSum: 3, reviewCount: 1 });

    const token = await context.tokenFor(customer);
    const edited = await context.patchReview(token, review.id, {
      overall: 2,
      food: null,
      title: 'Mejor de lo que pensaba',
      tags: ['good_value'],
      items: [
        { menuItemId: itemA.id, score: 2, recommends: true, tags: [] },
        { menuItemId: itemC.id, score: 5, recommends: false, tags: [] },
      ],
    });
    expect(edited.status).toBe(200);
    const parsed = reviewResponseSchema.parse(edited.body);
    expect(parsed).toMatchObject({
      id: review.id,
      visitId: review.visitId,
      overall: 2,
      food: null,
      title: 'Mejor de lo que pensaba',
      tags: ['good_value'],
    });
    expect(parsed.editedAt).toBe(context.clock.now().toISOString());
    expect(parsed.items.map((item) => item.menuItemId).sort()).toEqual([itemA.id, itemC.id].sort());

    // RN-14: el comercio ajusta solo la diferencia del overall y cada producto lo suyo.
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 2, reviewCount: 1 });
    expect(await itemScore(itemA.id)).toEqual({ scoreSum: 2, reviewCount: 1 });
    expect(await itemScore(itemB.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(itemC.id)).toEqual({ scoreSum: 5, reviewCount: 1 });

    // Sin items en el pedido, la lista se conserva y solo cambia lo enviado.
    const partial = await context.patchReview(token, review.id, { title: null });
    expect(partial.status).toBe(200);
    const reparsed = reviewResponseSchema.parse(partial.body);
    expect(reparsed.title).toBeNull();
    expect(reparsed.items).toHaveLength(2);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 2, reviewCount: 1 });
  });

  it('rn13 permite editar exactamente a las 48 h y rechaza un segundo después con reloj fijo', async () => {
    const publishedAt = new Date('2026-12-06T15:00:00.000Z');
    const context = setup({ clockStart: publishedAt });
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: publishedAt });
    const customer = await createUser(db, { emailVerifiedAt: publishedAt });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
      publishedAt,
    });

    context.clock.set(new Date(publishedAt.getTime() + 48 * 60 * 60 * 1000));
    const atLimit = await context.patchReview(await context.tokenFor(customer), review.id, {
      overall: 5,
    });
    expect(atLimit.status).toBe(200);

    context.clock.set(new Date(publishedAt.getTime() + 48 * 60 * 60 * 1000 + 1000));
    const afterLimit = await context.patchReview(await context.tokenFor(customer), review.id, {
      overall: 3,
    });
    expect(afterLimit.status).toBe(409);
    expect(afterLimit.headers['content-type']).toMatch(problem);
    expect(afterLimit.body).toMatchObject({ code: 'review_not_editable' });
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 5, reviewCount: 1 });
  });

  it('rn13 rechaza editar una reseña oculta o ya borrada', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });

    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: context.clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'Contenido denunciado en revisión',
      })
      .where(eq(reviews.id, review.id));
    const hidden = await context.patchReview(await context.tokenFor(customer), review.id, {
      overall: 1,
    });
    expect(hidden.status).toBe(409);
    expect(hidden.body).toMatchObject({ code: 'review_not_editable' });

    await db
      .update(reviews)
      .set({ deletedAt: context.clock.now() })
      .where(eq(reviews.id, review.id));
    const deleted = await context.patchReview(await context.tokenFor(customer), review.id, {
      overall: 1,
    });
    expect(deleted.status).toBe(409);
    expect(deleted.body).toMatchObject({ code: 'review_not_editable' });
  });

  it('rn22, rn23 y rn27 limitan editar al autor: sin sesión 401, admin 403, otro cliente 404', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });

    expect((await context.http.patch(`${root}/${review.id}`).send({ overall: 1 })).status).toBe(
      401,
    );
    expect(
      (await context.patchReview(await context.tokenFor(admin), review.id, { overall: 1 })).status,
    ).toBe(403);
    for (const user of [other, owner, staff]) {
      const response = await context.patchReview(await context.tokenFor(user), review.id, {
        overall: 1,
      });
      expect(response.status).toBe(404);
      expect(response.body).toMatchObject({ code: 'not_found' });
    }
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
  });

  it('rechaza uuid malformado y cuerpos inválidos o con visitId sin tocar la reseña', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const { review, visit } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });
    const token = await context.tokenFor(customer);

    expect((await context.patchReview(token, 'no-es-un-uuid', { overall: 1 })).status).toBe(400);
    for (const body of [
      { overall: 6 },
      { overall: 0 },
      { visitId: visit.id },
      { items: [] },
      {
        items: [
          { menuItemId: item.id, score: 4, recommends: true, tags: [] },
          { menuItemId: item.id, score: 5, recommends: true, tags: [] },
        ],
      },
    ]) {
      const response = await context.patchReview(token, review.id, body);
      expect(response.status).toBe(400);
    }
    const kept = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(kept?.overall).toBe(4);
  });

  it('rn10 y rn24 rechazan productos ajenos en la edición y la edición con el comercio desactivado', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const other = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const foreign = await createMenuItem(db, other.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });
    const token = await context.tokenFor(customer);

    const invalid = await context.patchReview(token, review.id, {
      items: [{ menuItemId: foreign.id, score: 5, recommends: true, tags: [] }],
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body).toMatchObject({ code: 'invalid_menu_item' });

    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    const inactive = await context.patchReview(token, review.id, { overall: 5 });
    expect(inactive.status).toBe(409);
    expect(inactive.body).toMatchObject({ code: 'merchant_inactive' });
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 4, reviewCount: 1 });
  });
});

describe('borrado de reseñas (HU-12, RN-11, RN-13, RN-14, RN-17)', () => {
  it('rn13 y rn14 borran la reseña, la sacan del puntaje y de la vista pública sin borrar la visita', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const [itemA, itemB] = await createMenuItems(merchant.id, 2);
    if (!itemA || !itemB) throw new Error('Faltan platos de prueba');
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const { review, visit } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [
        { menuItemId: itemA.id, score: 5 },
        { menuItemId: itemB.id, score: 3 },
      ],
    });

    const response = await context.deleteReview(await context.tokenFor(customer), review.id);
    expect(response.status).toBe(204);
    expect(response.text).toBe('');

    const deleted = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(deleted?.deletedAt).toEqual(context.clock.now());
    expect(deleted?.visitId).toBe(visit.id);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(itemA.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(itemB.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'review.deleted', reviewId: review.id }),
      expect.any(String),
    );

    // RN-11: la visita sigue ocupada y no habilita otra reseña.
    const again = await context.postReview(await context.tokenFor(customer), {
      visitId: visit.id,
      overall: 5,
      food: 5,
      body: REVIEW_BODY,
      items: [{ menuItemId: itemA.id, score: 5, recommends: true, tags: [] }],
    });
    expect(again.status).toBe(409);

    // Borrarla de nuevo no la encuentra.
    const second = await context.deleteReview(await context.tokenFor(customer), review.id);
    expect(second.status).toBe(404);
  });

  it('rn13 permite borrar después de las 48 h, oculta o con el comercio desactivado', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });

    context.clock.set(new Date(context.clock.now().getTime() + 30 * 24 * 60 * 60 * 1000));
    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: context.clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'Contenido denunciado en revisión',
      })
      .where(eq(reviews.id, review.id));
    // RN-14: al ocultarse la reseña la moderación ya la sacó del puntaje; el borrado no resta de nuevo.
    await db
      .update(merchants)
      .set({ scoreSum: 0, reviewCount: 0 })
      .where(eq(merchants.id, merchant.id));
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));

    const response = await context.deleteReview(await context.tokenFor(customer), review.id);
    expect(response.status).toBe(204);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    const deleted = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(deleted?.deletedAt).toEqual(context.clock.now());
  });

  it('rn17 borra las fotos del bucket después del commit y un fallo de Storage no revierte el borrado', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });
    const paths = [
      `reviews/${review.id}/${randomUUID()}.jpg`,
      `reviews/${review.id}/${randomUUID()}.jpg`,
    ];
    for (const [index, path] of paths.entries()) {
      context.fake.upload(path);
      await db.insert(reviewPhotos).values({ reviewId: review.id, url: path, sortOrder: index });
    }

    const response = await context.deleteReview(await context.tokenFor(customer), review.id);
    expect(response.status).toBe(204);
    expect(context.fake.removed.sort()).toEqual(paths.sort());
    expect(
      await db.query.reviewPhotos.findMany({ where: eq(reviewPhotos.reviewId, review.id) }),
    ).toHaveLength(0);

    // Con Storage caído, el borrado igual queda hecho y el fallo se registra.
    const failing = createFakeStorage({ failRemove: true });
    const context2 = setup({ storage: failing.storage });
    const customer2 = await createUser(db, { emailVerifiedAt: context2.clock.now() });
    const { review: review2 } = await publishReview(context2, {
      customerId: customer2.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 3 }],
    });
    const path2 = `reviews/${review2.id}/${randomUUID()}.jpg`;
    await db.insert(reviewPhotos).values({ reviewId: review2.id, url: path2, sortOrder: 0 });
    const response2 = await context2.deleteReview(await context2.tokenFor(customer2), review2.id);
    expect(response2.status).toBe(204);
    const deleted2 = await db.query.reviews.findFirst({ where: eq(reviews.id, review2.id) });
    expect(deleted2?.deletedAt).not.toBeNull();
    expect(context2.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'review.photo_cleanup_failed' }),
      expect.any(String),
    );
  });

  it('rn14 dos borrados concurrentes descuentan el puntaje una sola vez', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });

    const token = await context.tokenFor(customer);
    const [first, second] = await Promise.all([
      context.deleteReview(token, review.id),
      context.deleteReview(token, review.id),
    ]);
    expect([first.status, second.status].sort()).toEqual([204, 404]);
    expect(await merchantScore(merchant.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
    expect(await itemScore(item.id)).toEqual({ scoreSum: 0, reviewCount: 0 });
  });

  it('rn22 limita borrar al autor: sin sesión 401, admin 403, otro cliente o el dueño 404', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const item = await createMenuItem(db, merchant.id);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const other = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: context.clock.now() });
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const { review } = await publishReview(context, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      items: [{ menuItemId: item.id, score: 4 }],
    });

    expect((await context.http.delete(`${root}/${review.id}`)).status).toBe(401);
    expect((await context.deleteReview(await context.tokenFor(admin), review.id)).status).toBe(403);
    for (const user of [other, owner]) {
      expect((await context.deleteReview(await context.tokenFor(user), review.id)).status).toBe(
        404,
      );
    }
    const kept = await db.query.reviews.findFirst({ where: eq(reviews.id, review.id) });
    expect(kept?.deletedAt).toBeNull();
  });
});
