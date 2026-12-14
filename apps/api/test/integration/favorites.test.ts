import { randomUUID } from 'node:crypto';
import { favoriteListResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  favorites,
  merchantTypes,
  merchants,
  openingHours,
  users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createImageStorage, type ImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantFavoritesRepository } from '../../src/modules/merchants/merchants-favorites.repository.ts';
import { createMerchantFavoritesRouter } from '../../src/modules/merchants/merchants-favorites.routes.ts';
import { createMerchantFavoritesService } from '../../src/modules/merchants/merchants-favorites.service.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const root = '/api/v1/me/favorites';
const problem = /application\/problem\+json/;

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values([
    { slug: 'cafe', name: 'Cafetería' },
    { slug: 'restaurant', name: 'Restaurante' },
  ]);
});
afterAll(async () => db.$client.end());

const createTestMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

function setup(
  options: {
    clockStart?: Date;
    disableStorage?: boolean;
    beforeAddTransaction?: () => Promise<void>;
  } = {},
) {
  const clock = new TestClock(options.clockStart);
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const baseRepository = createMerchantFavoritesRepository(db);
  const repository = options.beforeAddTransaction
    ? {
        ...baseRepository,
        transaction: async <T>(operation: Parameters<typeof baseRepository.transaction<T>>[0]) => {
          await options.beforeAddTransaction?.();
          return baseRepository.transaction(operation);
        },
      }
    : baseRepository;
  const storage: Pick<ImageStorage, 'publicUrl'> = options.disableStorage
    ? createImageStorage(null)
    : { publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`) };
  const service = createMerchantFavoritesService({ repository, storage, now });
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      favorites: createMerchantFavoritesRouter(service, authenticate),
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

describe('favoritos del cliente', () => {
  it('rn23 y rn27 exigen sesión de cliente activo y rechazan visitantes, bajas y admins', async () => {
    const { http, clock, tokenFor } = setup();
    const merchant = await createTestMerchant();
    const deactivated = await createUser(db, {
      emailVerifiedAt: clock.now(),
      deactivatedAt: clock.now(),
    });
    const admin = await createUser(db, { role: 'admin', emailVerifiedAt: clock.now() });

    const calls = () => [
      http.get(root),
      http.put(`${root}/${merchant.id}`),
      http.delete(`${root}/${merchant.id}`),
    ];

    for (const call of calls()) {
      await call.expect(401).expect('Content-Type', problem).expect('Cache-Control', 'no-store');
    }

    const deactivatedToken = await tokenFor(deactivated);
    for (const call of calls()) {
      await call
        .auth(deactivatedToken, { type: 'bearer' })
        .expect(401)
        .expect('Content-Type', problem)
        .expect('Cache-Control', 'no-store');
    }

    const adminToken = await tokenFor(admin);
    for (const call of calls()) {
      const response = await call
        .auth(adminToken, { type: 'bearer' })
        .expect(403)
        .expect('Content-Type', problem)
        .expect('Cache-Control', 'no-store');
      expect(response.body).toMatchObject({ status: 403, code: 'forbidden' });
    }
  });

  it('rn22 permite marcar, listar y desmarcar favoritos sin verificar el email y siempre con no-store', async () => {
    const { http, tokenFor } = setup();
    const unverified = await createUser(db, { emailVerifiedAt: null });
    const merchant = await createTestMerchant();
    const token = await tokenFor(unverified);

    await http
      .put(`${root}/${merchant.id}`)
      .auth(token, { type: 'bearer' })
      .expect(204)
      .expect('Cache-Control', 'no-store');

    const listed = await http
      .get(root)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const parsed = favoriteListResponseSchema.parse(listed.body);
    expect(parsed.items.map((item) => item.id)).toEqual([merchant.id]);

    await http
      .delete(`${root}/${merchant.id}`)
      .auth(token, { type: 'bearer' })
      .expect(204)
      .expect('Cache-Control', 'no-store');

    const empty = await http
      .get(root)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    expect(favoriteListResponseSchema.parse(empty.body)).toEqual({ items: [] });
  });

  it('rn08 permite a dueños y empleados marcar, listar y desmarcar favoritos, incluso su propio comercio', async () => {
    const { http, clock, tokenFor } = setup();
    const ownMerchant = await createTestMerchant({ name: 'Comercio Propio' });
    const otherMerchant = await createTestMerchant({ name: 'Otro Comercio' });
    const owner = await createUser(db, { emailVerifiedAt: clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: clock.now() });
    await createMerchantMember(db, ownMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, ownMerchant.id, { userId: staff.id, role: 'staff' });

    for (const member of [owner, staff]) {
      const token = await tokenFor(member);
      await http.put(`${root}/${ownMerchant.id}`).auth(token, { type: 'bearer' }).expect(204);
      await http.put(`${root}/${otherMerchant.id}`).auth(token, { type: 'bearer' }).expect(204);
      const listed = await http.get(root).auth(token, { type: 'bearer' }).expect(200);
      expect(
        favoriteListResponseSchema
          .parse(listed.body)
          .items.map((item) => item.id)
          .sort(),
      ).toEqual([ownMerchant.id, otherMerchant.id].sort());
      await http.delete(`${root}/${ownMerchant.id}`).auth(token, { type: 'bearer' }).expect(204);
    }
  });

  it('rechaza identificadores de comercio que no son UUID con 400 problem+json', async () => {
    const { http, tokenFor } = setup();
    const customer = await createUser(db);
    const token = await tokenFor(customer);

    for (const call of [http.put(`${root}/no-es-uuid`), http.delete(`${root}/no-es-uuid`)]) {
      const response = await call
        .auth(token, { type: 'bearer' })
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body).toMatchObject({ status: 400, code: 'validation_failed' });
    }
  });

  it('hu22 es idempotente al marcar (también en concurrencia) y al desmarcar', async () => {
    const { http, clock, tokenFor } = setup();
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    const merchant = await createTestMerchant();
    const inactive = await createTestMerchant({ active: false });
    const token = await tokenFor(customer);

    // Dos PUT simultáneos y uno posterior (incluso con UUID en mayúsculas) dejan una sola fila.
    await Promise.all([
      http.put(`${root}/${merchant.id}`).auth(token, { type: 'bearer' }).expect(204),
      http.put(`${root}/${merchant.id.toUpperCase()}`).auth(token, { type: 'bearer' }).expect(204),
    ]);
    const initialCreatedAt = clock.now();
    clock.advance(60_000);
    await http.put(`${root}/${merchant.id}`).auth(token, { type: 'bearer' }).expect(204);

    const stored = await db.select().from(favorites).where(eq(favorites.customerId, customer.id));
    expect(stored).toHaveLength(1);
    expect(stored[0]?.createdAt).toEqual(initialCreatedAt);

    // Desmarcar dos veces, o un comercio inexistente o desactivado, responde 204 sin fallar.
    await http.delete(`${root}/${merchant.id}`).auth(token, { type: 'bearer' }).expect(204);
    await http.delete(`${root}/${merchant.id}`).auth(token, { type: 'bearer' }).expect(204);
    await http.delete(`${root}/${inactive.id}`).auth(token, { type: 'bearer' }).expect(204);
    await http.delete(`${root}/${randomUUID()}`).auth(token, { type: 'bearer' }).expect(204);
  });

  it('rn24 rechaza marcar comercios desactivados o inexistentes y oculta los desactivados hasta reactivarlos', async () => {
    const { http, tokenFor } = setup();
    const customer = await createUser(db);
    const active = await createTestMerchant({ name: 'Bodegón Activo' });
    const disabled = await createTestMerchant({ name: 'Bodegón Desactivado', active: false });
    const token = await tokenFor(customer);

    for (const targetId of [disabled.id, randomUUID()]) {
      const response = await http
        .put(`${root}/${targetId}`)
        .auth(token, { type: 'bearer' })
        .expect(404)
        .expect('Content-Type', problem);
      expect(response.body).toMatchObject({
        status: 404,
        code: 'not_found',
        title: 'No encontramos este comercio',
      });
    }

    await http.put(`${root}/${active.id}`).auth(token, { type: 'bearer' }).expect(204);

    // Al desactivarse deja de aparecer en el listado, pero conserva el vínculo si se reactiva.
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, active.id));
    const whileInactive = await http.get(root).auth(token, { type: 'bearer' }).expect(200);
    expect(favoriteListResponseSchema.parse(whileInactive.body)).toEqual({ items: [] });

    await db.update(merchants).set({ active: true }).where(eq(merchants.id, active.id));
    const afterReactivate = await http.get(root).auth(token, { type: 'bearer' }).expect(200);
    expect(favoriteListResponseSchema.parse(afterReactivate.body).items.map((m) => m.id)).toEqual([
      active.id,
    ]);

    // Desmarcar un favorito preexistente mientras el comercio está desactivado borra la relación.
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, active.id));
    await http.delete(`${root}/${active.id}`).auth(token, { type: 'bearer' }).expect(204);
    await db.update(merchants).set({ active: true }).where(eq(merchants.id, active.id));
    const afterRemovedWhileInactive = await http
      .get(root)
      .auth(token, { type: 'bearer' })
      .expect(200);
    expect(favoriteListResponseSchema.parse(afterRemovedWhileInactive.body)).toEqual({ items: [] });
  });

  it('rn14, rn40 y rn41 ordena del más reciente al más antiguo (con desempate por id) y calcula puntuación, abierto ahora e imágenes', async () => {
    // Domingo 01:30 en Argentina (04:30 UTC): dentro de la franja nocturna del sábado 20:00–02:00.
    const { http, clock, storage, tokenFor } = setup({
      clockStart: new Date('2026-12-06T04:30:00.000Z'),
    });
    const customer = await createUser(db, { emailVerifiedAt: clock.now() });
    const token = await tokenFor(customer);

    const tieHighId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
    const tieLowId = '00000000-0000-4000-8000-000000000001';
    const first = await createTestMerchant({
      id: tieHighId,
      name: 'Café Nuevo',
      slug: 'cafe-nuevo',
      typeSlug: 'cafe',
      priceRange: 1,
      scoreSum: 9,
      reviewCount: 2,
    });
    const tied = await createTestMerchant({
      id: tieLowId,
      name: 'Cafetería Desempate',
      slug: 'cafeteria-desempate',
      typeSlug: 'cafe',
      priceRange: 2,
      scoreSum: 0,
      reviewCount: 0,
    });
    const secondId = randomUUID();
    const logoPath = `merchants/${secondId}/logo/${randomUUID()}.webp`;
    const coverPath = `merchants/${secondId}/cover/${randomUUID()}.jpg`;
    const second = await createTestMerchant({
      id: secondId,
      name: 'Parrilla Nocturna',
      slug: 'parrilla-nocturna',
      typeSlug: 'restaurant',
      priceRange: 3,
      logoUrl: logoPath,
      coverUrl: coverPath,
      scoreSum: 14,
      reviewCount: 3,
    });
    // Dos franjas en el mismo comercio para ejercitar la agrupación en lote con Map.
    await db.insert(openingHours).values([
      {
        merchantId: second.id,
        dayOfWeek: 3,
        opensAt: '10:00',
        closesAt: '14:00',
      },
      {
        merchantId: second.id,
        dayOfWeek: 6,
        opensAt: '20:00',
        closesAt: '02:00',
      },
    ]);

    // Dos favoritos con el mismo createdAt: desempata asc(merchantId) (tieLowId antes que tieHighId).
    await http.put(`${root}/${first.id}`).auth(token, { type: 'bearer' }).expect(204);
    await http.put(`${root}/${tied.id}`).auth(token, { type: 'bearer' }).expect(204);
    clock.advance(30_000);
    await http.put(`${root}/${second.id}`).auth(token, { type: 'bearer' }).expect(204);

    const response = await http
      .get(root)
      .auth(token, { type: 'bearer' })
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const body = favoriteListResponseSchema.parse(response.body);
    expect(body.items).toEqual([
      {
        id: second.id,
        slug: 'parrilla-nocturna',
        name: 'Parrilla Nocturna',
        typeSlug: 'restaurant',
        address: second.address,
        priceRange: 3,
        logoUrl: storage.publicUrl(logoPath),
        coverUrl: storage.publicUrl(coverPath),
        averageScore: 4.7,
        reviewCount: 3,
        isNew: false,
        openNow: true,
        favoritedAt: '2026-12-06T04:30:30.000Z',
      },
      {
        id: tied.id,
        slug: 'cafeteria-desempate',
        name: 'Cafetería Desempate',
        typeSlug: 'cafe',
        address: tied.address,
        priceRange: 2,
        logoUrl: null,
        coverUrl: null,
        averageScore: null,
        reviewCount: 0,
        isNew: true,
        openNow: false,
        favoritedAt: '2026-12-06T04:30:00.000Z',
      },
      {
        id: first.id,
        slug: 'cafe-nuevo',
        name: 'Café Nuevo',
        typeSlug: 'cafe',
        address: first.address,
        priceRange: 1,
        logoUrl: null,
        coverUrl: null,
        averageScore: null,
        reviewCount: 2,
        isNew: true,
        openNow: false,
        favoritedAt: '2026-12-06T04:30:00.000Z',
      },
    ]);
  });

  it('sin Storage configurado responde igual con logoUrl y coverUrl en null', async () => {
    const { http, tokenFor } = setup({ disableStorage: true });
    const customer = await createUser(db);
    const merchantId = randomUUID();
    const merchant = await createTestMerchant({
      id: merchantId,
      logoUrl: `merchants/${merchantId}/logo/${randomUUID()}.png`,
    });
    const token = await tokenFor(customer);

    await http.put(`${root}/${merchant.id}`).auth(token, { type: 'bearer' }).expect(204);
    const response = await http.get(root).auth(token, { type: 'bearer' }).expect(200);
    expect(favoriteListResponseSchema.parse(response.body).items[0]).toMatchObject({
      logoUrl: null,
      coverUrl: null,
    });
  });

  it('aísla los favoritos entre clientes: cada uno solo ve y borra los suyos', async () => {
    const { http, tokenFor } = setup();
    const alice = await createUser(db);
    const bob = await createUser(db);
    const merchant = await createTestMerchant();
    const aliceToken = await tokenFor(alice);
    const bobToken = await tokenFor(bob);

    await http.put(`${root}/${merchant.id}`).auth(aliceToken, { type: 'bearer' }).expect(204);

    const bobList = await http.get(root).auth(bobToken, { type: 'bearer' }).expect(200);
    expect(favoriteListResponseSchema.parse(bobList.body)).toEqual({ items: [] });

    await http.delete(`${root}/${merchant.id}`).auth(bobToken, { type: 'bearer' }).expect(204);

    const aliceList = await http.get(root).auth(aliceToken, { type: 'bearer' }).expect(200);
    expect(favoriteListResponseSchema.parse(aliceList.body).items.map((m) => m.id)).toEqual([
      merchant.id,
    ]);
  });

  it('rn23 rechaza marcar un favorito si la cuenta se da de baja antes de escribir', async () => {
    const customer = await createUser(db);
    const merchant = await createTestMerchant();
    const { http, clock, tokenFor } = setup({
      beforeAddTransaction: async () => {
        await db.update(users).set({ deactivatedAt: clock.now() }).where(eq(users.id, customer.id));
      },
    });
    const token = await tokenFor(customer);

    await http
      .put(`${root}/${merchant.id}`)
      .auth(token, { type: 'bearer' })
      .expect(401)
      .expect('Content-Type', problem);

    expect(await db.select().from(favorites)).toEqual([]);
  });
});
