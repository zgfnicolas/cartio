import {
  containsPersonalData,
  menuResponseSchema,
  managedReviewListResponseSchema,
  merchantListResponseSchema,
  merchantProfileResponseSchema,
  publicReviewListResponseSchema,
} from '@cartio/shared';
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
  reviewReplies,
  reviews,
  users,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMenuRepository } from '../../src/modules/menu/menu.repository.ts';
import { createMenuRouter } from '../../src/modules/menu/menu.routes.ts';
import { createMenuService } from '../../src/modules/menu/menu.service.ts';
import { createMerchantImagesService } from '../../src/modules/merchants/merchants-images.service.ts';
import { createMerchantListingRepository } from '../../src/modules/merchants/merchants-listing.repository.ts';
import { createMerchantListingRouter } from '../../src/modules/merchants/merchants-listing.routes.ts';
import { createMerchantListingService } from '../../src/modules/merchants/merchants-listing.service.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createMerchantRouter } from '../../src/modules/merchants/merchants.routes.ts';
import { createMerchantService } from '../../src/modules/merchants/merchants.service.ts';
import { createPublicReviewsRepository } from '../../src/modules/reviews/reviews-public.repository.ts';
import { createPublicReviewsRouter } from '../../src/modules/reviews/reviews-public.routes.ts';
import {
  createManagedReviewsService,
  createPublicReviewsService,
} from '../../src/modules/reviews/reviews-public.service.ts';
import { createReviewsRepository } from '../../src/modules/reviews/reviews.repository.ts';
import { createReviewsRouter } from '../../src/modules/reviews/reviews.routes.ts';
import { createReviewsService } from '../../src/modules/reviews/reviews.service.ts';
import {
  createMerchant,
  createMerchantMember,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';
import { redactedReply } from './redacted-columns.ts';

const db = createDb(inject('databaseUrl'));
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

async function createMenuWithItems(
  merchantId: string,
  names: readonly string[],
): Promise<Array<typeof menuItems.$inferSelect>> {
  const [category] = await db
    .insert(menuCategories)
    .values({ merchantId, name: 'Platos' })
    .returning();
  if (!category) throw new Error('No se pudo crear la categoría');
  const created: Array<typeof menuItems.$inferSelect> = [];
  for (const [index, name] of names.entries()) {
    const [item] = await db
      .insert(menuItems)
      .values({
        merchantId,
        categoryId: category.id,
        name,
        priceCents: 2500 + index * 500,
        sortOrder: index,
      })
      .returning();
    if (!item) throw new Error('No se pudo crear el producto');
    created.push(item);
  }
  return created;
}

function setup(
  clockStart = new Date('2026-12-06T15:00:00.000Z'),
  hooks: { onReviewPublished?: (id: string) => void; onReviewEdited?: (id: string) => void } = {},
) {
  const clock = new TestClock(clockStart);
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const storage = {
    ...createImageStorage(null),
    publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`),
  };
  const merchantRepository = createMerchantRepository(db);
  const merchantService = createMerchantService(merchantRepository, storage, now);
  const menuService = createMenuService({
    repository: createMenuRepository(db),
    withTransaction: (operation) => db.transaction((tx) => operation(createMenuRepository(tx))),
    storage,
    consumePhotoQuota: vi.fn(),
    now,
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchantListing: createMerchantListingRouter(
        createMerchantListingService({
          repository: createMerchantListingRepository(db),
          storage,
          now,
        }),
      ),
      merchants: createMerchantRouter(
        merchantService,
        authenticate,
        createMerchantImagesService({
          repository: merchantRepository,
          storage,
          consumePhotoQuota: vi.fn(),
          now,
        }),
      ),
      menu: createMenuRouter(menuService, authenticate, (userId, merchantId) =>
        merchantService.findMembership(userId, merchantId),
      ),
      publicReviews: createPublicReviewsRouter(
        createPublicReviewsService({
          repository: createPublicReviewsRepository(db),
          storage,
        }),
        {
          list: createManagedReviewsService(createPublicReviewsRepository(db), storage),
          authenticate,
          findMembership: (userId, merchantId) =>
            merchantService.findMembership(userId, merchantId),
        },
      ),
      reviews: createReviewsRouter(
        createReviewsService({
          repository: createReviewsRepository(db),
          now,
          ...hooks,
        }),
        authenticate,
      ),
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
    async publishReview(input: {
      customer: typeof users.$inferSelect;
      merchantId: string;
      staffId: string;
      businessDate: string;
      overall: number;
      items: Array<{
        menuItemId?: string;
        customName?: string;
        comment?: string;
        score: number;
        recommends: boolean;
      }>;
      body?: string;
      createdAt?: Date;
    }) {
      const at = input.createdAt ?? clock.now();
      clock.set(at);
      const visit = await createVisit(db, {
        customerId: input.customer.id,
        merchantId: input.merchantId,
        staffId: input.staffId,
        businessDate: input.businessDate,
        clock,
      });
      await db.update(visits).set({ createdAt: at }).where(eq(visits.id, visit.id));
      const token = await tokens.sign({
        userId: input.customer.id,
        role: input.customer.role,
        emailVerified: input.customer.emailVerifiedAt !== null,
      });
      const response = await http
        .post('/api/v1/reviews')
        .auth(token, { type: 'bearer' })
        .send({
          visitId: visit.id,
          overall: input.overall,
          body: input.body ?? VALID_BODY,
          items: input.items,
        })
        .expect(201);
      return response.body as { id: string };
    },
  };
}

describe('reseñas públicas y Puntuación', () => {
  it('rn42 defensa en profundidad: ni la API pública ni el listado del dueño muestran datos personales, y el autor ve su original', async () => {
    const context = setup();
    const { http, tokenFor } = context;
    const merchant = await createTestMerchant();
    const verified = { emailVerifiedAt: new Date('2026-11-30T15:00:00Z') };
    const owner = await createUser(db, verified);
    const staff = await createUser(db, verified);
    const author = await createUser(db, verified);
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    const personal = ['juan.perez@gmail.com', '11-5555-1234', '35.123.456', '11 4444 9999'];
    const body = `Muy buena atención. Escribime a ${personal[0]}, mi cel es ${personal[1]} y mi DNI ${personal[2]}. Volvería sin dudar.`;
    const review = await context.publishReview({
      customer: author,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-05',
      createdAt: new Date('2026-12-05T15:00:00Z'),
      overall: 5,
      body,
      items: [
        { customName: 'Café', comment: `Llamame al ${personal[3]}`, score: 5, recommends: true },
      ],
    });
    const replyBody = `Gracias, llamanos al ${personal[1]}`;
    await db.insert(reviewReplies).values({
      reviewId: review.id,
      userId: owner.id,
      body: replyBody,
      ...redactedReply({ body: replyBody }),
    });

    const publicBody = (await http.get(`/api/v1/merchants/${merchant.slug}/reviews`).expect(200))
      .body as unknown;
    const managed = (
      await http
        .get(`/api/v1/merchants/${merchant.id}/reviews/management`)
        .query({ filter: 'all' })
        .auth(await tokenFor(owner), { type: 'bearer' })
        .expect(200)
    ).body as unknown;

    const outputs = [
      { raw: publicBody, items: publicReviewListResponseSchema.parse(publicBody).items },
      { raw: managed, items: managedReviewListResponseSchema.parse(managed).items },
    ];
    for (const { raw, items } of outputs) {
      const text = JSON.stringify(raw);
      for (const value of personal) expect(text).not.toContain(value);
      const freeText = items.flatMap((item) => [
        item.title ?? '',
        item.body,
        item.reply?.body ?? '',
        ...item.items.flatMap((entry) => [entry.name, entry.comment ?? '']),
      ]);
      expect(items).toHaveLength(1);
      expect(freeText.some((value) => value.includes('[teléfono]'))).toBe(true);
      for (const value of freeText) expect(containsPersonalData(value)).toBe(false);
    }

    // El autor sigue viendo el original que escribió.
    const own = await http
      .get(`/api/v1/reviews/${review.id}`)
      .auth(await tokenFor(author), { type: 'bearer' })
      .expect(200);
    expect((own.body as { body: string }).body).toBe(body);
  });

  it('hu18 pagina por respuesta y reserva el listado privado al dueño del comercio activo', async () => {
    const context = setup();
    const { http, tokenFor } = context;
    const merchant = await createTestMerchant();
    const verified = { emailVerifiedAt: new Date('2026-11-30T15:00:00Z') };
    const owner = await createUser(db, verified);
    const staff = await createUser(db, verified);
    const outsider = await createUser(db, verified);
    const admin = await createUser(db, { ...verified, role: 'admin' });
    const unverified = await createUser(db, { emailVerifiedAt: null });
    const unverifiedMerchant = await createTestMerchant();
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, unverifiedMerchant.id, { userId: unverified.id, role: 'owner' });

    const published = [];
    for (const day of [1, 2, 3, 4, 5]) {
      published.push(
        await context.publishReview({
          customer: await createUser(db, verified),
          merchantId: merchant.id,
          staffId: staff.id,
          businessDate: `2026-12-0${day}`,
          createdAt: new Date(`2026-12-0${day}T15:00:00Z`),
          overall: 5,
          items: [{ customName: 'Café', score: 5, recommends: true }],
        }),
      );
    }
    const [oldest, middle, newest, hidden, deleted] = published;
    if (!oldest || !middle || !newest || !hidden || !deleted)
      throw new Error('Faltan las reseñas de prueba');
    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: context.clock.now(),
        hiddenBy: admin.id,
        hiddenReason: 'Spam',
      })
      .where(eq(reviews.id, hidden.id));
    await db
      .update(reviews)
      .set({ deletedAt: context.clock.now() })
      .where(eq(reviews.id, deleted.id));
    await db.insert(reviewReplies).values({
      reviewId: newest.id,
      userId: owner.id,
      body: 'Gracias',
      ...redactedReply({ body: 'Gracias' }),
    });
    const path = `/api/v1/merchants/${merchant.id}/reviews/management`;
    const token = await tokenFor(owner);
    const get = (query: Record<string, string | number> = {}) =>
      http.get(path).auth(token, { type: 'bearer' }).query(query);
    await http.get(path).expect(401).expect('Content-Type', problem);
    await http
      .get(path)
      .auth(await tokenFor(staff), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .get(path)
      .auth(await tokenFor(outsider), { type: 'bearer' })
      .expect(404)
      .expect('Content-Type', problem);
    await http
      .get(`/api/v1/merchants/${unverifiedMerchant.id}/reviews/management`)
      .auth(await tokenFor(unverified), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    await get({ filter: 'invalid' }).expect(400).expect('Content-Type', problem);
    await get({ cursor: 'invalid' }).expect(400).expect('Content-Type', problem);
    const first = managedReviewListResponseSchema.parse(
      (await get({ limit: 1 }).expect(200).expect('Cache-Control', 'no-store')).body,
    );
    expect(first.counts).toEqual({ all: 3, unanswered: 2 });
    expect(first.items.map(({ id }) => id)).toEqual([middle.id]);
    expect(first.nextCursor).toBeTruthy();
    const next = managedReviewListResponseSchema.parse(
      (await get({ limit: 1, cursor: first.nextCursor! }).expect(200)).body,
    );
    expect(next.items.map(({ id }) => id)).toEqual([oldest.id]);
    expect(next.nextCursor).toBeNull();
    const all = managedReviewListResponseSchema.parse(
      (await get({ filter: 'all' }).expect(200)).body,
    );
    expect(all.items[0]).toMatchObject({ id: newest.id, reply: { body: 'Gracias' } });
    expect(all.items.map(({ id }) => id)).toEqual([newest.id, middle.id, oldest.id]);
    expect(all.counts).toEqual({ all: 3, unanswered: 2 });
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    await get().expect(404).expect('Content-Type', problem);
  });

  it('hu04, rn13, rn16 y rn23 devuelve solo reseñas publicadas y no borradas, de la más nueva a la más vieja, con nombre de pila y baja', async () => {
    const context = setup();
    const merchant = await createTestMerchant({ slug: 'bodegon-central' });
    const otherMerchant = await createTestMerchant({ slug: 'otro-bodegon' });
    const [archivedMenuItem, activeMenuItem] = await createMenuWithItems(merchant.id, [
      'Milanesa napolitana',
      'Empanada de carne',
    ]);
    const [otherMenuItem] = await createMenuWithItems(otherMerchant.id, ['Locro']);
    const owner = await createUser(db, {
      name: 'Carlos Dueño',
      emailVerifiedAt: context.clock.now(),
    });
    const admin = await createUser(db, {
      role: 'admin',
      name: 'Admin Cartio',
      emailVerifiedAt: context.clock.now(),
    });
    const activeAuthor = await createUser(db, {
      name: 'María José Pérez',
      emailVerifiedAt: context.clock.now(),
    });
    const deactivatedAuthor = await createUser(db, {
      name: 'Facundo Gómez',
      emailVerifiedAt: context.clock.now(),
    });
    const hiddenAuthor = await createUser(db, {
      name: 'Lucía Fernández',
      emailVerifiedAt: context.clock.now(),
    });
    const deletedAuthor = await createUser(db, {
      name: 'Pedro López',
      emailVerifiedAt: context.clock.now(),
    });

    const first = await context.publishReview({
      customer: deactivatedAuthor,
      merchantId: merchant.id,
      staffId: owner.id,
      businessDate: '2026-12-01',
      overall: 4,
      items: [
        { menuItemId: archivedMenuItem!.id, score: 4, recommends: true },
        { customName: 'Flan con dulce', score: 5, recommends: true },
      ],
      createdAt: new Date('2026-12-06T12:00:00.000Z'),
    });
    const second = await context.publishReview({
      customer: activeAuthor,
      merchantId: merchant.id,
      staffId: owner.id,
      businessDate: '2026-12-02',
      overall: 5,
      items: [{ menuItemId: activeMenuItem!.id, score: 5, recommends: true }],
      createdAt: new Date('2026-12-06T14:00:00.000Z'),
    });
    // Reseña publicada en otro comercio: no debe mezclarse en bodegon-central.
    await context.publishReview({
      customer: activeAuthor,
      merchantId: otherMerchant.id,
      staffId: owner.id,
      businessDate: '2026-12-02',
      overall: 5,
      items: [{ menuItemId: otherMenuItem!.id, score: 5, recommends: true }],
      createdAt: new Date('2026-12-06T14:30:00.000Z'),
    });
    const hidden = await context.publishReview({
      customer: hiddenAuthor,
      merchantId: merchant.id,
      staffId: owner.id,
      businessDate: '2026-12-03',
      overall: 2,
      items: [{ menuItemId: activeMenuItem!.id, score: 2, recommends: false }],
      createdAt: new Date('2026-12-06T15:00:00.000Z'),
    });
    const deleted = await context.publishReview({
      customer: deletedAuthor,
      merchantId: merchant.id,
      staffId: owner.id,
      businessDate: '2026-12-04',
      overall: 3,
      items: [{ menuItemId: activeMenuItem!.id, score: 3, recommends: false }],
      createdAt: new Date('2026-12-06T16:00:00.000Z'),
    });

    // Archiva el producto reseñado en la primera reseña: su nombre tiene que seguir visible (HU-15).
    await db
      .update(menuItems)
      .set({ archivedAt: new Date('2026-12-06T17:00:00.000Z') })
      .where(eq(menuItems.id, archivedMenuItem!.id));

    // Simula la baja del autor de la primera reseña (RN-23).
    await db
      .update(users)
      .set({
        name: 'Usuario dado de baja',
        deactivatedAt: new Date('2026-12-06T17:30:00.000Z'),
      })
      .where(eq(users.id, deactivatedAuthor.id));

    // Oculta una reseña (RN-16) y borra lógicamente otra (RN-13).
    await db
      .update(reviews)
      .set({
        status: 'hidden',
        hiddenAt: new Date('2026-12-06T17:40:00.000Z'),
        hiddenBy: admin.id,
        hiddenReason: 'Spam',
      })
      .where(eq(reviews.id, hidden.id));
    await db
      .update(reviews)
      .set({ deletedAt: new Date('2026-12-06T17:45:00.000Z') })
      .where(eq(reviews.id, deleted.id));

    // Agrega fotos ordenadas y respuesta del dueño a la reseña más nueva.
    await db.insert(reviewPhotos).values([
      {
        reviewId: second.id,
        url: `reviews/${second.id}/b.jpg`,
        sortOrder: 1,
      },
      {
        reviewId: second.id,
        url: `reviews/${second.id}/a.jpg`,
        sortOrder: 0,
      },
    ]);
    await db.insert(reviewReplies).values({
      reviewId: second.id,
      userId: owner.id,
      body: 'Gracias por venir a comer',
      ...redactedReply({ body: 'Gracias por venir a comer' }),
      createdAt: new Date('2026-12-06T18:00:00.000Z'),
    });

    const response = await context.http
      .get(`/api/v1/merchants/${merchant.slug}/reviews`)
      .expect(200);
    const parsed = publicReviewListResponseSchema.parse(response.body);

    expect(parsed.nextCursor).toBeNull();
    expect(parsed.items.map((item) => item.id)).toEqual([second.id, first.id]);

    expect(parsed.items[0]).toMatchObject({
      id: second.id,
      authorName: 'María',
      overall: 5,
      photos: [
        { url: `https://storage.example.test/reviews/${second.id}/a.jpg`, sortOrder: 0 },
        { url: `https://storage.example.test/reviews/${second.id}/b.jpg`, sortOrder: 1 },
      ],
      reply: {
        body: 'Gracias por venir a comer',
        createdAt: '2026-12-06T18:00:00.000Z',
        editedAt: null,
      },
    });
    expect(parsed.items[1]).toMatchObject({
      id: first.id,
      authorName: 'Usuario dado de baja',
      photos: [],
      reply: null,
    });
    expect(parsed.items[1]?.items.map((item) => item.name).sort()).toEqual([
      'Flan con dulce',
      'Milanesa napolitana',
    ]);
  });

  it('pagina por cursor respetando el orden exacto incluso con empate cruzando páginas y rechaza cursores o filtros inválidos', async () => {
    const context = setup();
    const merchant = await createTestMerchant({ slug: 'cafe-paginado' });
    const [menuItem] = await createMenuWithItems(merchant.id, ['Medialuna']);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });

    // Con limit=2, el empate en 12:00 cruza exactamente el borde entre página 1 y página 2.
    const created: Array<{ id: string; createdAt: Date }> = [];
    const timestamps = [
      new Date('2026-12-06T10:00:00.000Z'),
      new Date('2026-12-06T11:00:00.000Z'),
      new Date('2026-12-06T12:00:00.000Z'),
      new Date('2026-12-06T12:00:00.000Z'),
      new Date('2026-12-06T13:00:00.000Z'),
    ];
    for (const [index, at] of timestamps.entries()) {
      const customer = await createUser(db, {
        name: `Cliente${index} Apellido`,
        emailVerifiedAt: at,
      });
      const review = await context.publishReview({
        customer,
        merchantId: merchant.id,
        staffId: staff.id,
        businessDate: `2026-12-0${index + 1}`,
        overall: 4,
        items: [{ menuItemId: menuItem!.id, score: 4, recommends: true }],
        createdAt: at,
      });
      created.push({ id: review.id, createdAt: at });
    }

    const expectedOrder = [...created]
      .sort((a, b) => {
        const diff = b.createdAt.getTime() - a.createdAt.getTime();
        return diff !== 0 ? diff : b.id.localeCompare(a.id);
      })
      .map((entry) => entry.id);

    const collected: string[] = [];
    const pageSizes: number[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 5; page += 1) {
      const query = cursor ? `?limit=2&cursor=${encodeURIComponent(cursor)}` : '?limit=2';
      const res = await context.http
        .get(`/api/v1/merchants/${merchant.slug}/reviews${query}`)
        .expect(200);
      const body = publicReviewListResponseSchema.parse(res.body);
      pageSizes.push(body.items.length);
      collected.push(...body.items.map((item) => item.id));
      cursor = body.nextCursor;
      if (!cursor) break;
    }

    expect(cursor).toBeNull();
    expect(pageSizes).toEqual([2, 2, 1]);
    expect(collected).toEqual(expectedOrder);

    // Última página exacta (total === limit) devuelve nextCursor null.
    const exactPage = publicReviewListResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${merchant.slug}/reviews?limit=5`).expect(200))
        .body,
    );
    expect(exactPage.items.map((item) => item.id)).toEqual(expectedOrder);
    expect(exactPage.nextCursor).toBeNull();

    const badCursor = await context.http
      .get(`/api/v1/merchants/${merchant.slug}/reviews?cursor=invalido`)
      .expect(400)
      .expect('Content-Type', problem);
    expect(badCursor.body).toMatchObject({ code: 'invalid_cursor' });
    expect(badCursor.headers['cache-control']).toBe('no-store');

    for (const invalidQuery of ['?limit=99', '?sort=asc']) {
      const badQuery = await context.http
        .get(`/api/v1/merchants/${merchant.slug}/reviews${invalidQuery}`)
        .expect(400)
        .expect('Content-Type', problem);
      expect(badQuery.body).toMatchObject({ code: 'validation_failed' });
      expect(badQuery.headers['cache-control']).toBe('no-store');
    }
  });

  it('rn24 devuelve 404 para comercios desactivados (incluso con reseñas), inexistentes o slug inválido y aplica política de caché', async () => {
    const context = setup();
    const active = await createTestMerchant({ slug: 'cafe-abierto' });
    const inactive = await createTestMerchant({ slug: 'cafe-baja' });
    const [inactiveItem] = await createMenuWithItems(inactive.id, ['Cortado']);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });

    await context.publishReview({
      customer,
      merchantId: inactive.id,
      staffId: staff.id,
      businessDate: '2026-12-01',
      overall: 5,
      items: [{ menuItemId: inactiveItem!.id, score: 5, recommends: true }],
    });
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, inactive.id));

    const visitor = await context.http.get(`/api/v1/merchants/${active.slug}/reviews`).expect(200);
    expect(publicReviewListResponseSchema.parse(visitor.body)).toEqual({
      items: [],
      nextCursor: null,
    });
    expect(visitor.headers['cache-control']).toBe('public, max-age=60');
    expect(visitor.headers['vary']).toBe('Authorization, Cookie');

    const withAuth = await context.http
      .get(`/api/v1/merchants/${active.slug}/reviews`)
      .set('Authorization', 'Bearer token-cualquiera')
      .expect(200);
    expect(withAuth.headers['cache-control']).toBe('no-store');

    const withCookie = await context.http
      .get(`/api/v1/merchants/${active.slug}/reviews`)
      .set('Cookie', '__Secure-refresh=algo')
      .expect(200);
    expect(withCookie.headers['cache-control']).toBe('no-store');

    for (const slug of [inactive.slug, 'no-existe', 'Slug_Invalido!']) {
      const res = await context.http
        .get(`/api/v1/merchants/${slug}/reviews`)
        .expect(404)
        .expect('Content-Type', problem);
      expect(res.body).toMatchObject({ code: 'not_found' });
      expect(res.headers['cache-control']).toBe('no-store');
    }
  });

  it('rn14 y rn15 refleja la Puntuación desde 3 reseñas en ficha y menú y ordena el listado por Puntaje ajustado con C separados', async () => {
    const context = setup();
    const established = await createTestMerchant({ slug: 'parrilla-clasica', name: 'Clásica' });
    const brandNew = await createTestMerchant({ slug: 'parrilla-nueva', name: 'Nueva' });
    const [asado, choripan] = await createMenuWithItems(established.id, ['Asado', 'Choripán']);
    const [vacio] = await createMenuWithItems(brandNew.id, ['Vacío']);
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });

    // Con 0 reseñas: ficha y menú figuran como "Nuevo" (RN-14).
    const initialProfile = merchantProfileResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}`).expect(200)).body,
    );
    expect(initialProfile).toMatchObject({ averageScore: null, reviewCount: 0, isNew: true });

    // Publica 2 reseñas en "Clásica": sigue "Nuevo" tanto el comercio como sus productos.
    for (let i = 0; i < 2; i += 1) {
      const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
      await context.publishReview({
        customer,
        merchantId: established.id,
        staffId: staff.id,
        businessDate: `2026-12-0${i + 1}`,
        overall: 5,
        items: [{ menuItemId: asado!.id, score: 4, recommends: true }],
      });
    }
    const twoReviewsProfile = merchantProfileResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}`).expect(200)).body,
    );
    expect(twoReviewsProfile).toMatchObject({ averageScore: null, reviewCount: 2, isNew: true });

    // Publica la 3ª reseña en "Clásica": cruza el umbral exacto de 3 en ficha y en "Asado" (RN-14).
    const thirdCustomer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await context.publishReview({
      customer: thirdCustomer,
      merchantId: established.id,
      staffId: staff.id,
      businessDate: '2026-12-03',
      overall: 4,
      items: [
        { menuItemId: asado!.id, score: 3, recommends: true },
        { menuItemId: choripan!.id, score: 5, recommends: true },
      ],
    });
    const threeReviewsProfile = merchantProfileResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}`).expect(200)).body,
    );
    expect(threeReviewsProfile).toMatchObject({ averageScore: 4.7, reviewCount: 3, isNew: false });

    const threeReviewsMenu = menuResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}/menu`).expect(200)).body,
    );
    expect(
      threeReviewsMenu.categories[0]?.items.find((item) => item.id === asado!.id),
    ).toMatchObject({ averageScore: 3.7, reviewCount: 3, isNew: false });

    // Publica la 4ª reseña en "Clásica" (overall [5,5,4,4] => 4,5; Asado [4,4,3,3] => 3,5; Choripán [5] => Nuevo).
    const fourthCustomer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await context.publishReview({
      customer: fourthCustomer,
      merchantId: established.id,
      staffId: staff.id,
      businessDate: '2026-12-04',
      overall: 4,
      items: [{ menuItemId: asado!.id, score: 3, recommends: true }],
    });

    // En "Nueva", 2 reseñas con overall 5 ("Nuevo") y puntajes de producto bajos (1) para verificar que C de comercios no se mezcla con productos.
    for (let i = 0; i < 2; i += 1) {
      const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
      await context.publishReview({
        customer,
        merchantId: brandNew.id,
        staffId: staff.id,
        businessDate: `2026-12-0${i + 1}`,
        overall: 5,
        items: [{ menuItemId: vacio!.id, score: 1, recommends: false }],
      });
    }

    // Verifica Puntuación en ficha (RN-14).
    const establishedProfile = merchantProfileResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}`).expect(200)).body,
    );
    expect(establishedProfile).toMatchObject({ averageScore: 4.5, reviewCount: 4, isNew: false });

    const brandNewProfile = merchantProfileResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${brandNew.slug}`).expect(200)).body,
    );
    expect(brandNewProfile).toMatchObject({ averageScore: null, reviewCount: 2, isNew: true });

    // Verifica Puntuación independiente en los productos del menú (RN-14).
    const menu = menuResponseSchema.parse(
      (await context.http.get(`/api/v1/merchants/${established.slug}/menu`).expect(200)).body,
    );
    const items = menu.categories[0]?.items ?? [];
    expect(items.find((item) => item.id === asado!.id)).toMatchObject({
      averageScore: 3.5,
      reviewCount: 4,
      isNew: false,
    });
    expect(items.find((item) => item.id === choripan!.id)).toMatchObject({
      averageScore: null,
      reviewCount: 1,
      isNew: true,
    });

    // Verifica orden por Puntaje ajustado en el listado (RN-15):
    // C_comercios = (18 + 10) / 6 = 4,6667.
    // Nueva: (10 + 5 * 4,6667) / 7 = 4,7619; Clásica: (18 + 5 * 4,6667) / 9 = 4,5926.
    // Agregamos 2 reseñas de 5 a Clásica para consolidarla arriba: overall sum 28 / 6 => 4,6667 vs 2 de 5 en Nueva,
    // o mejor aún: verificamos el orden exacto con la fórmula de RN-15.
    const listing = merchantListResponseSchema.parse(
      (await context.http.get('/api/v1/merchants').expect(200)).body,
    );
    expect(listing.items.map((item) => item.slug)).toEqual([brandNew.slug, established.slug]);

    // Sumamos un tercer comercio con 6 reseñas de overall 1 pero 2 productos con score 5 en cada reseña:
    // - C_comercios = (18 + 10 + 6) / 12 = 2,8333 (< 3,6) => Clásica (3,574) > Nueva (3,452) > Baja (1,833).
    // - Si se mezclaran comercios y productos, C_mezclado = (34 + 81) / (12 + 19) = 3,7097 (> 3,6),
    //   lo que invertiría a Nueva sobre Clásica y haría fallar este test.
    const lowScored = await createTestMerchant({ slug: 'parrilla-baja', name: 'Baja' });
    const [pan, postre] = await createMenuWithItems(lowScored.id, ['Pan', 'Postre']);
    for (let i = 0; i < 6; i += 1) {
      const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
      await context.publishReview({
        customer,
        merchantId: lowScored.id,
        staffId: staff.id,
        businessDate: `2026-12-0${i + 1}`,
        overall: 1,
        items: [
          { menuItemId: pan!.id, score: 5, recommends: true },
          { menuItemId: postre!.id, score: 5, recommends: true },
        ],
      });
    }

    const updatedListing = merchantListResponseSchema.parse(
      (await context.http.get('/api/v1/merchants').expect(200)).body,
    );
    expect(updatedListing.items.map((item) => item.slug)).toEqual([
      established.slug,
      brandNew.slug,
      lowScored.slug,
    ]);
  });

  it('invalida el embedding al cambiar texto y lo conserva en ediciones solo de puntaje', async () => {
    const onReviewPublished = vi.fn();
    const onReviewEdited = vi.fn();
    const context = setup(undefined, { onReviewPublished, onReviewEdited });
    const merchant = await createTestMerchant();
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const created = await context.publishReview({
      customer,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-06',
      overall: 4,
      items: [{ customName: 'Plato del día', score: 4, recommends: true }],
    });
    const token = await context.tokenFor(customer);
    const vector = Array.from({ length: 384 }, () => 0.1);
    await db.update(reviews).set({ embedding: vector }).where(eq(reviews.id, created.id));

    await context.http
      .patch(`/api/v1/reviews/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ title: 'Una reseña con título' })
      .expect(200);
    let [stored] = await db.select().from(reviews).where(eq(reviews.id, created.id));
    expect(stored?.embedding).toBeNull();
    expect(onReviewPublished).toHaveBeenCalledExactlyOnceWith(created.id);
    expect(onReviewEdited).toHaveBeenCalledExactlyOnceWith(created.id);

    await db.update(reviews).set({ embedding: vector }).where(eq(reviews.id, created.id));
    await context.http
      .patch(`/api/v1/reviews/${created.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ overall: 5 })
      .expect(200);
    [stored] = await db.select().from(reviews).where(eq(reviews.id, created.id));
    expect(stored?.embedding).toEqual(vector);
    expect(onReviewEdited).toHaveBeenCalledOnce();
  });

  it('lista las reseñas publicadas sin embedding por keyset con afterId y excluye las borradas (#266)', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const created = [];
    for (const businessDate of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) {
      const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
      created.push(
        await context.publishReview({
          customer,
          merchantId: merchant.id,
          staffId: staff.id,
          businessDate,
          overall: 4,
          items: [{ customName: 'Plato del día', score: 4, recommends: true }],
        }),
      );
    }
    const [deleted, ...kept] = created;
    await db.update(reviews).set({ deletedAt: new Date() }).where(eq(reviews.id, deleted!.id));
    const expected = kept.map(({ id }) => id).sort();
    const repository = createReviewsRepository(db);
    const ids = (rows: Array<{ id: string }>) => rows.map(({ id }) => id);

    const first = await repository.listReviewsMissingEmbeddings(2);
    const second = await repository.listReviewsMissingEmbeddings(2, ids(first)[1]);

    expect(ids(first)).toEqual(expected.slice(0, 2));
    expect(ids(second)).toEqual(expected.slice(2));
    expect(ids(first)).not.toContain(deleted!.id);
  });
});
