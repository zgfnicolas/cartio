import { randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import {
  managedMenuResponseSchema,
  menuItemResponseSchema,
  menuResponseSchema,
} from '@cartio/shared';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchantMembers,
  merchantTypes,
  merchants,
  redemptions,
  rewards,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createImageStorage, type ImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createMerchantService } from '../../src/modules/merchants/merchants.service.ts';
import { createMenuRepository } from '../../src/modules/menu/menu.repository.ts';
import { createMenuRouter } from '../../src/modules/menu/menu.routes.ts';
import { createMenuService } from '../../src/modules/menu/menu.service.ts';
import {
  createMerchant,
  createMerchantMember,
  createMenuItem,
  createUser,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/merchants';
const problem = /application\/problem\+json/;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

function setup(beforeWrite?: () => Promise<void>) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const merchantService = createMerchantService(
    createMerchantRepository(db),
    createImageStorage(null),
    now,
  );
  const repository = createMenuRepository(db);
  const storage = {
    ...createImageStorage(null),
    createSignedUpload: vi.fn<ImageStorage['createSignedUpload']>(({ ownerId }) =>
      Promise.resolve({
        path: `menu-items/${ownerId}/${randomUUID()}.png`,
        uploadUrl: 'https://storage.example.test/signed-upload',
        token: 'signed-token',
      }),
    ),
    verifyUploadedImage: vi
      .fn<ImageStorage['verifyUploadedImage']>()
      .mockResolvedValue({ size: 1024, contentType: 'image/png' }),
    publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`),
  };
  const service = createMenuService({
    repository,
    withTransaction: async (operation) => {
      await beforeWrite?.();
      return db.transaction((tx) => operation(createMenuRepository(tx)));
    },
    storage,
    consumePhotoQuota: vi.fn(),
    now,
  });
  const router = createMenuRouter(
    service,
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
    (userId, merchantId) => merchantService.findMembership(userId, merchantId),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      menu: router,
    }),
  );
  return {
    clock,
    http,
    storage,
    tokenFor: (user: typeof users.$inferSelect) =>
      tokens.sign({
        userId: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      }),
  };
}

const createTestMerchant = (overrides: Partial<typeof merchants.$inferInsert> = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

describe('menú del comercio', () => {
  it('expone el menú público ordenado, conserva agotados y oculta archivados e inactivos', async () => {
    const context = setup();
    const merchant = await createTestMerchant({ slug: 'cafe-del-barrio' });
    const [later, earlier] = await db
      .insert(menuCategories)
      .values([
        { merchantId: merchant.id, name: 'Dulces', sortOrder: 1 },
        { merchantId: merchant.id, name: 'Cafés', sortOrder: 0 },
      ])
      .returning();
    expect(later).toBeDefined();
    expect(earlier).toBeDefined();
    const [soldOut] = await db
      .insert(menuItems)
      .values({
        merchantId: merchant.id,
        categoryId: earlier!.id,
        name: 'Café con leche',
        priceCents: 2500,
        available: false,
      })
      .returning();
    await db.insert(menuItems).values({
      merchantId: merchant.id,
      categoryId: later!.id,
      name: 'Budín',
      priceCents: 1800,
      archivedAt: context.clock.now(),
    });
    expect(soldOut).toBeDefined();

    const response = await context.http.get(`${root}/${merchant.slug}/menu`).expect(200);
    expect(response.body).toMatchObject({
      merchantId: merchant.id,
      slug: merchant.slug,
      categories: [
        { name: 'Cafés', items: [{ id: soldOut!.id, available: false, priceCents: 2500 }] },
        { name: 'Dulces', items: [] },
      ],
    });

    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    for (const slug of [merchant.slug, 'no-existe']) {
      const missing = await context.http
        .get(`${root}/${slug}/menu`)
        .expect(404)
        .expect('Content-Type', problem);
      expect((missing.body as { code: string }).code).toBe('not_found');
    }
  });

  it('permite al dueño verificado gestionar categorías, productos y disponibilidad', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    const ownerToken = await context.tokenFor(owner);
    const staffToken = await context.tokenFor(staff);
    const path = `${root}/${merchant.id}/menu`;

    await context.http.post(`${path}/categories`).send({ name: 'Inválida' }).expect(401);
    await context.http
      .post(`${path}/categories`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'Cafés' })
      .expect(403);
    const category = (
      await context.http
        .post(`${path}/categories`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ name: 'Cafés' })
        .expect(201)
    ).body as { id: string };
    const created = await context.http
      .post(`${path}/items`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        categoryId: category.id,
        name: 'Café',
        description: null,
        priceCents: 2500,
        tags: ['vegetarian'],
        available: false,
      })
      .expect(201);
    const itemId = (created.body as { id: string }).id;
    expect(created.body).toMatchObject({ name: 'Café', available: false, photoUrl: null });

    await context.http
      .patch(`${path}/items/${itemId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ priceCents: 2800 })
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ priceCents: 2800, available: false }),
      );

    await context.http
      .patch(`${path}/items/${itemId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ priceCents: 2900, available: true })
      .expect(200)
      .expect(({ body }: { body: unknown }) =>
        expect(body).toMatchObject({ priceCents: 2900, available: true }),
      );

    const availability = await context.http
      .patch(`${path}/items/${itemId}/availability`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ available: false })
      .expect(200);
    expect(menuItemResponseSchema.parse(JSON.parse(availability.text) as unknown)).toMatchObject({
      available: false,
    });
    const managed = await context.http
      .get(`${path}/management`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const managedMenu = managedMenuResponseSchema.parse(JSON.parse(managed.text) as unknown);
    const categoryWithSoldOutItem = managedMenu.categories.find(
      (category) => category.name === 'Cafés',
    );
    expect(
      categoryWithSoldOutItem?.items.some((item) => item.id === itemId && !item.available),
    ).toBe(true);
    await context.http.get(`${root}/${merchant.id}/menu/management`).expect(401);
  });

  it('rn26 archiva sin borrar el producto ni el canje pendiente y desactiva su recompensa', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const customer = await createUser(db);
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const item = await createMenuItem(db, merchant.id);
    const [reward] = await db
      .insert(rewards)
      .values({
        merchantId: merchant.id,
        menuItemId: item.id,
        name: 'Café de regalo',
        stampCost: 10,
      })
      .returning();
    const [redemption] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: merchant.id,
        rewardId: reward!.id,
        stampCost: 10,
        code: '123456',
      })
      .returning();
    const token = await context.tokenFor(owner);

    await context.http
      .post(`${root}/${merchant.id}/menu/items/${item.id}/archive`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    const [storedReward] = await db.select().from(rewards).where(eq(rewards.id, reward!.id));
    const [storedRedemption] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, redemption!.id));
    expect(storedReward?.active).toBe(false);
    expect(storedRedemption?.status).toBe('pending');
    expect(await db.select().from(menuItems).where(eq(menuItems.id, item.id))).toHaveLength(1);
    const publicMenu = await context.http.get(`${root}/${merchant.slug}/menu`).expect(200);
    const parsedPublicMenu = menuResponseSchema.parse(JSON.parse(publicMenu.text) as unknown);
    expect(parsedPublicMenu.categories[0]?.items).toEqual([]);
  });

  it('rn17 firma fotos bajo el producto y no confirma una ruta de otro producto', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const item = await createMenuItem(db, merchant.id);
    const token = await context.tokenFor(owner);
    const photo = `${root}/${merchant.id}/menu/items/${item.id}/photo`;
    const upload = await context.http
      .post(`${photo}/upload-url`)
      .set('Authorization', `Bearer ${token}`)
      .send({ contentType: 'image/png' })
      .expect(201);
    const path = (upload.body as { path: string }).path;
    expect(path).toMatch(new RegExp(`^menu-items/${item.id}/`));

    await context.http
      .put(photo)
      .set('Authorization', `Bearer ${token}`)
      .send({ path: `menu-items/${randomUUID()}/${randomUUID()}.png` })
      .expect(400);
    await context.http
      .put(photo)
      .set('Authorization', `Bearer ${token}`)
      .send({ path })
      .expect(200, {
        photoUrl: `https://storage.example.test/${path}`,
      });
    expect(context.storage.verifyUploadedImage).toHaveBeenCalledExactlyOnceWith(path);
    const menu = await context.http.get(`${root}/${merchant.slug}/menu`).expect(200);
    const parsedMenu = menuResponseSchema.parse(JSON.parse(menu.text) as unknown);
    expect(parsedMenu.categories[0]?.items[0]?.photoUrl).toBe(
      `https://storage.example.test/${path}`,
    );
  });

  it('rn22 y rn24 vuelven a validar dueño y comercio activo en la transacción', async () => {
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: new Date() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const item = await createMenuItem(db, merchant.id);
    const context = setup(async () => {
      await db
        .delete(merchantMembers)
        .where(
          and(eq(merchantMembers.merchantId, merchant.id), eq(merchantMembers.userId, owner.id)),
        );
    });

    await context.http
      .patch(`${root}/${merchant.id}/menu/items/${item.id}`)
      .set('Authorization', `Bearer ${await context.tokenFor(owner)}`)
      .send({ name: 'No debe guardarse' })
      .expect(404);
    const [stored] = await db.select().from(menuItems).where(eq(menuItems.id, item.id));
    expect(stored?.name).toBe(item.name);
  });

  it('invalida el embedding al cambiar texto y conserva el vector en cambios de precio', async () => {
    const merchant = await createTestMerchant();
    const owner = await createUser(db, { emailVerifiedAt: new Date() });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const item = await createMenuItem(db, merchant.id, {
      embedding: Array.from({ length: 384 }, () => 0.1),
    });
    const context = setup();
    const path = `${root}/${merchant.id}/menu/items/${item.id}`;
    const token = await context.tokenFor(owner);

    await context.http
      .patch(path)
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Producto con texto actualizado' })
      .expect(200);
    let [stored] = await db.select().from(menuItems).where(eq(menuItems.id, item.id));
    expect(stored?.embedding).toBeNull();

    const vector = Array.from({ length: 384 }, () => 0.2);
    await db.update(menuItems).set({ embedding: vector }).where(eq(menuItems.id, item.id));
    await context.http
      .patch(path)
      .set('Authorization', `Bearer ${token}`)
      .send({ priceCents: item.priceCents + 100 })
      .expect(200);
    [stored] = await db.select().from(menuItems).where(eq(menuItems.id, item.id));
    expect(stored?.embedding).toEqual(vector);

    const repository = createMenuRepository(db);
    const source = await repository.findMenuItemEmbeddingSource(item.id);
    expect(source).toBeDefined();
    await db
      .update(menuItems)
      .set({ name: 'Texto más nuevo', embedding: null })
      .where(eq(menuItems.id, item.id));
    await expect(
      repository.saveMenuItemEmbeddingIfCurrent(
        source!,
        Array.from({ length: 384 }, () => 0.3),
      ),
    ).resolves.toBe(false);
    [stored] = await db.select().from(menuItems).where(eq(menuItems.id, item.id));
    expect(stored?.embedding).toBeNull();
  });

  it('lista los platos sin embedding por keyset con afterId, en orden y con el límite (#266)', async () => {
    const merchant = await createTestMerchant();
    const pending = [
      await createMenuItem(db, merchant.id, { name: 'Plato A' }),
      await createMenuItem(db, merchant.id, { name: 'Plato B' }),
      await createMenuItem(db, merchant.id, { name: 'Plato C' }),
    ].sort((a, b) => a.id.localeCompare(b.id));
    await createMenuItem(db, merchant.id, {
      name: 'Plato con vector',
      embedding: Array.from({ length: 384 }, () => 0.1),
    });
    const repository = createMenuRepository(db);
    const ids = (rows: Array<{ id: string }>) => rows.map(({ id }) => id);

    const first = await repository.listMenuItemsMissingEmbeddings(2);
    const second = await repository.listMenuItemsMissingEmbeddings(2, ids(first)[1]);
    const none = await repository.listMenuItemsMissingEmbeddings(2, pending[2]?.id);

    expect(ids(first)).toEqual([pending[0]?.id, pending[1]?.id]);
    expect(ids(second)).toEqual([pending[2]?.id]);
    expect(none).toEqual([]);
  });
});
