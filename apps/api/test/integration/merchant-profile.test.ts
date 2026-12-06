import { merchantProfileResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantMembers,
  merchantTypes,
  merchants,
  openingHours,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createMerchantRouter } from '../../src/modules/merchants/merchants.routes.ts';
import { createMerchantService } from '../../src/modules/merchants/merchants.service.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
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

const createTestMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

function setup(beforeWrite?: () => Promise<void>) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const repository = createMerchantRepository(db);
  const service = createMerchantService(
    {
      ...repository,
      async updateOwnedProfile(...args) {
        await beforeWrite?.();
        return repository.updateOwnedProfile(...args);
      },
    },
    now,
  );
  const router = createMerchantRouter(
    service,
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      merchants: router,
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
    patch: (merchantId: string, token: string, data: object) =>
      http.patch(`${root}/${merchantId}`).set('Authorization', `Bearer ${token}`).send(data),
  };
}

describe('ficha pública y perfil del comercio', () => {
  it('hu04 expone la ficha sin sesión, ordena horarios y excluye datos internos', async () => {
    const { http } = setup();
    const merchant = await createTestMerchant({
      slug: 'cafe-prueba',
      services: ['wifi'],
      paymentMethods: ['cash'],
    });
    await db.insert(openingHours).values([
      { merchantId: merchant.id, dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      { merchantId: merchant.id, dayOfWeek: 1, opensAt: '00:00', closesAt: '00:00' },
    ]);
    const response = await http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(response.body)).toEqual({
      id: merchant.id,
      slug: merchant.slug,
      name: merchant.name,
      typeSlug: 'cafe',
      address: merchant.address,
      location: { longitude: merchant.location.x, latitude: merchant.location.y },
      priceRange: merchant.priceRange,
      description: null,
      phone: null,
      whatsapp: null,
      socialLinks: {},
      services: ['wifi'],
      paymentMethods: ['cash'],
      openingHours: [
        { dayOfWeek: 1, opensAt: '00:00', closesAt: '00:00' },
        { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      ],
    });
  });

  it('rn24 oculta los comercios desactivados del mismo modo que los inexistentes', async () => {
    const { http } = setup();
    const disabled = await createTestMerchant({ slug: 'comercio-desactivado', active: false });
    for (const slug of [disabled.slug, 'comercio-inexistente']) {
      const response = await http
        .get(`${root}/${slug}`)
        .expect(404)
        .expect('Content-Type', problem);
      expect(response.body).toMatchObject({
        status: 404,
        code: 'not_found',
        title: 'No encontramos este comercio',
      });
    }
  });

  it('hu27 edita solo los campos autorizados y permite limpiar datos explícitamente', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const user = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: user.id, role: 'owner' });
    const token = await context.tokenFor(user);
    const patch = {
      description: ' Una descripción ',
      address: 'Nueva dirección 20',
      location: { longitude: -57.8, latitude: -35.2 },
      phone: '5555-1234',
      whatsapp: '+54 9 11 5555-1234',
      socialLinks: { instagram: 'https://www.instagram.com/cafe/' },
      priceRange: 4,
      services: ['wifi', 'outdoor_seating'],
      paymentMethods: ['credit', 'transfer'],
    };
    const first = await context.patch(merchant.id, token, patch).expect(200);
    expect(merchantProfileResponseSchema.parse(first.body)).toMatchObject({
      ...patch,
      description: 'Una descripción',
      name: merchant.name,
      slug: merchant.slug,
    });
    const removal = {
      description: null,
      phone: null,
      whatsapp: null,
      socialLinks: {},
      services: [],
      paymentMethods: [],
    };
    const second = await context.patch(merchant.id, token, removal).expect(200);
    const profile = merchantProfileResponseSchema.parse(second.body);
    expect(profile).toMatchObject({
      ...removal,
      address: patch.address,
      location: patch.location,
      priceRange: patch.priceRange,
    });
    const publicResponse = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(publicResponse.body).toEqual(profile);
    const [stored] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
    expect(stored).toMatchObject({
      ...removal,
      active: true,
      updatedAt: context.clock.now(),
      location: { x: -57.8, y: -35.2 },
    });
  });

  it('hu27 rechaza campos ajenos, listas fuera del catálogo y ubicaciones inválidas', async () => {
    const context = setup();
    const merchant = await createTestMerchant();
    const user = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: user.id, role: 'owner' });
    const token = await context.tokenFor(user);
    for (const patch of [
      {},
      { name: 'Otro nombre' },
      { active: false },
      { address: ' ' },
      { location: { longitude: 181, latitude: 0 } },
      { priceRange: 5 },
      { services: ['pet_friendly'] },
      { paymentMethods: ['bitcoin'] },
      { socialLinks: { web: 'ftp://example.test' } },
    ])
      await context.patch(merchant.id, token, patch).expect(400).expect('Content-Type', problem);
    expect(await db.select().from(merchants)).toEqual([merchant]);
  });

  it('rn22 y rn24 restringen la edición a un dueño verificado de ese comercio activo', async () => {
    const context = setup();
    const ownMerchant = await createTestMerchant();
    const otherMerchant = await createTestMerchant({ active: false });
    const owner = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    const unverified = await createUser(db);
    const activeOtherMerchant = await createTestMerchant();
    await createMerchantMember(db, ownMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, ownMerchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, otherMerchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, activeOtherMerchant.id, {
      userId: unverified.id,
      role: 'owner',
    });
    const patch = { description: 'No debe grabarse' };
    const ownerToken = await context.tokenFor(owner);
    await context.http
      .patch(`${root}/${ownMerchant.id}`)
      .send(patch)
      .expect(401)
      .expect('Content-Type', problem);
    await context
      .patch(ownMerchant.id, await context.tokenFor(staff), patch)
      .expect(403)
      .expect('Content-Type', problem);
    await context
      .patch(activeOtherMerchant.id, await context.tokenFor(unverified), patch)
      .expect(403)
      .expect('Content-Type', problem);
    await context
      .patch(activeOtherMerchant.id, ownerToken, patch)
      .expect(404)
      .expect('Content-Type', problem);
    await context
      .patch(otherMerchant.id, ownerToken, patch)
      .expect(404)
      .expect('Content-Type', problem);
    for (const id of [ownMerchant.id, otherMerchant.id, activeOtherMerchant.id]) {
      const [stored] = await db
        .select({ description: merchants.description })
        .from(merchants)
        .where(eq(merchants.id, id));
      expect(stored?.description).toBeNull();
    }
  });

  it('rn20 y rn24 vuelven a comprobar membresía y actividad al escribir', async () => {
    for (const revoke of ['owner', 'active'] as const) {
      const merchant = await createTestMerchant();
      const owner = await createUser(db, { emailVerifiedAt: new Date() });
      await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
      const context = setup(async () => {
        if (revoke === 'owner') {
          await db.delete(merchantMembers).where(eq(merchantMembers.merchantId, merchant.id));
        } else {
          await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
        }
      });
      await context
        .patch(merchant.id, await context.tokenFor(owner), { description: 'No debe grabarse' })
        .expect(404)
        .expect('Content-Type', problem);
      const [stored] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
      expect(stored?.description).toBeNull();
    }
  });
});
