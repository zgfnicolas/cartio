import { randomUUID } from 'node:crypto';
import { merchantProfileResponseSchema, photoUploadResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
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
import { createImageStorage, type ImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { ApiError } from '../../src/middlewares/problem.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchantImagesService } from '../../src/modules/merchants/merchants-images.service.ts';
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
  const storage = {
    ...createImageStorage(null),
    createSignedUpload: vi.fn<ImageStorage['createSignedUpload']>(({ ownerId, imageKind }) =>
      Promise.resolve({
        path: imagePath(ownerId, imageKind ?? 'logo'),
        uploadUrl: 'https://storage.example.test/signed-upload',
        token: 'signed-token',
      }),
    ),
    verifyUploadedImage: vi
      .fn<ImageStorage['verifyUploadedImage']>()
      .mockResolvedValue({ size: 1024, contentType: 'image/png' }),
    publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`),
    remove: vi.fn<ImageStorage['remove']>().mockResolvedValue(undefined),
  };
  const consumePhotoQuota = vi.fn<(userId: string) => void>();
  const service = createMerchantService(
    {
      ...repository,
      async updateOwnedProfile(...args) {
        await beforeWrite?.();
        return repository.updateOwnedProfile(...args);
      },
    },
    storage,
    now,
  );
  const router = createMerchantRouter(
    service,
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
    createMerchantImagesService({ repository, storage, consumePhotoQuota, now }),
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
    storage,
    consumePhotoQuota,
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
  it('hu27 muestra el perfil por ID solo al dueño verificado del comercio activo', async () => {
    const { http, tokenFor } = setup();
    const owner = await createUser(db, { emailVerifiedAt: new Date() });
    const staff = await createUser(db, { emailVerifiedAt: new Date() });
    const outsider = await createUser(db, { emailVerifiedAt: new Date() });
    const unverified = await createUser(db);
    const merchant = await createTestMerchant();
    const inactive = await createTestMerchant({ active: false });
    const unverifiedMerchant = await createTestMerchant();
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await createMerchantMember(db, inactive.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, unverifiedMerchant.id, { userId: unverified.id, role: 'owner' });
    const path = `${root}/${merchant.id}/owner-profile`;
    const response = await http
      .get(path)
      .auth(await tokenFor(owner), { type: 'bearer' })
      .expect(200);
    expect(merchantProfileResponseSchema.parse(response.body).id).toBe(merchant.id);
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
      .get(`${root}/${inactive.id}/owner-profile`)
      .auth(await tokenFor(owner), { type: 'bearer' })
      .expect(404);
    await http
      .get(`${root}/${unverifiedMerchant.id}/owner-profile`)
      .auth(await tokenFor(unverified), { type: 'bearer' })
      .expect(403)
      .expect('Content-Type', problem);
    await http
      .get(`${root}/no-es-un-uuid/owner-profile`)
      .auth(await tokenFor(owner), { type: 'bearer' })
      .expect(400)
      .expect('Content-Type', problem);
  });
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
      logoUrl: null,
      coverUrl: null,
      averageScore: null,
      reviewCount: 0,
      isNew: true,
      openingHours: [
        { dayOfWeek: 1, opensAt: '00:00', closesAt: '00:00' },
        { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      ],
      // El reloj del test queda en un jueves a las 09:00 de Argentina: ninguna franja lo cubre.
      openNow: false,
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

const imagePath = (merchantId: string, kind: string) =>
  `merchants/${merchantId}/${kind}/${randomUUID()}.png`;

async function setupImages() {
  const app = setup();
  const merchant = await createTestMerchant();
  const owner = await createUser(db, { emailVerifiedAt: app.clock.now() });
  await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
  const token = await app.tokenFor(owner);
  const image = (kind: string) => `${root}/${merchant.id}/images/${kind}`;
  return {
    ...app,
    merchant,
    owner,
    token,
    image,
    sign: (kind: string, merchantId = merchant.id) =>
      app.http
        .post(`${root}/${merchantId}/images/${kind}/upload-url`)
        .auth(token, { type: 'bearer' })
        .send({ contentType: 'image/png' }),
    confirm: (kind: string, path: string) =>
      app.http.put(image(kind)).auth(token, { type: 'bearer' }).send({ path }),
    getProfile: () => app.http.get(`${root}/${merchant.slug}`),
  };
}

describe('imágenes del comercio', () => {
  it('rn17 firma logo y portada, guarda sus rutas y las publica como URLs', async () => {
    const { merchant, owner, sign, confirm, getProfile, storage, consumePhotoQuota } =
      await setupImages();
    const logo = photoUploadResponseSchema.parse(
      (await sign('logo', merchant.id.toUpperCase()).expect(201)).body,
    ).path;
    const cover = photoUploadResponseSchema.parse((await sign('cover').expect(201)).body).path;
    expect(storage.createSignedUpload).toHaveBeenCalledWith({
      folder: 'merchants',
      ownerId: merchant.id,
      imageKind: 'logo',
      contentType: 'image/png',
    });
    expect(consumePhotoQuota.mock.calls).toEqual([[owner.id], [owner.id]]);

    await confirm('logo', logo).expect(200, { logoUrl: storage.publicUrl(logo), coverUrl: null });
    await confirm('cover', cover).expect(200, {
      logoUrl: storage.publicUrl(logo),
      coverUrl: storage.publicUrl(cover),
    });
    const [saved] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
    expect(saved).toMatchObject({ logoUrl: logo, coverUrl: cover });
    const profile = await getProfile().expect(200);
    expect(merchantProfileResponseSchema.parse(profile.body)).toMatchObject({
      logoUrl: storage.publicUrl(logo),
      coverUrl: storage.publicUrl(cover),
    });
  });

  it('rn22 y rn24 limitan los dos pasos al dueño verificado de un comercio activo', async () => {
    const { merchant, owner, http, image, token, tokenFor, storage, consumePhotoQuota } =
      await setupImages();
    const staff = await createUser(db, { emailVerifiedAt: new Date() });
    const outsider = await createUser(db, { emailVerifiedAt: new Date() });
    const unverified = await createUser(db);
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    const requests = () => [
      http.post(`${image('logo')}/upload-url`).send({ contentType: 'image/png' }),
      http.put(image('logo')).send({ path: imagePath(merchant.id, 'logo') }),
    ];
    for (const call of requests()) await call.expect(401).expect('Content-Type', problem);
    for (const [user, status] of [
      [staff, 403],
      [outsider, 404],
    ] as const) {
      const bearer = await tokenFor(user);
      for (const call of requests()) {
        await call.auth(bearer, { type: 'bearer' }).expect(status).expect('Content-Type', problem);
      }
    }
    await db
      .update(merchantMembers)
      .set({ userId: unverified.id })
      .where(eq(merchantMembers.userId, owner.id));
    const unverifiedToken = await tokenFor(unverified);
    for (const call of requests()) {
      await call
        .auth(unverifiedToken, { type: 'bearer' })
        .expect(403)
        .expect('Content-Type', problem);
    }
    await db
      .update(merchantMembers)
      .set({ userId: owner.id })
      .where(eq(merchantMembers.userId, unverified.id));
    await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
    for (const call of requests()) {
      await call.auth(token, { type: 'bearer' }).expect(404).expect('Content-Type', problem);
    }
    expect(storage.createSignedUpload).not.toHaveBeenCalled();
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();
    expect(consumePhotoQuota).not.toHaveBeenCalled();
  });

  it('rn17 rechaza rutas ajenas, tipos inválidos y subidas inválidas sin cambiar la ficha', async () => {
    const { merchant, http, image, token, confirm, getProfile, storage } = await setupImages();
    await http
      .post(`${image('logo')}/upload-url`)
      .auth(token, { type: 'bearer' })
      .send({ contentType: 'image/gif' })
      .expect(400)
      .expect('Content-Type', problem);
    await confirm('banner', imagePath(merchant.id, 'logo'))
      .expect(400)
      .expect('Content-Type', problem);
    await confirm('logo', imagePath(randomUUID(), 'logo'))
      .expect(400)
      .expect('Content-Type', problem);
    await confirm('logo', imagePath(merchant.id, 'cover'))
      .expect(400)
      .expect('Content-Type', problem);
    expect(storage.verifyUploadedImage).not.toHaveBeenCalled();

    storage.verifyUploadedImage.mockRejectedValueOnce(
      new ApiError(400, 'invalid_image', 'Imagen inválida'),
    );
    await confirm('logo', imagePath(merchant.id, 'logo'))
      .expect(400)
      .expect('Content-Type', problem);
    const profile = await getProfile().expect(200);
    expect(profile.body).toMatchObject({ logoUrl: null, coverUrl: null });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn17 reemplaza solo la imagen elegida y deja los objetos anteriores para la limpieza manual', async () => {
    const { merchant, confirm, storage } = await setupImages();
    const previous = imagePath(merchant.id, 'logo');
    const current = imagePath(merchant.id, 'logo');
    const cover = imagePath(merchant.id, 'cover');
    await confirm('logo', previous).expect(200);
    await confirm('cover', cover).expect(200);
    await confirm('logo', current).expect(200);
    await confirm('logo', current).expect(200);
    const [saved] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
    expect(saved).toMatchObject({ logoUrl: current, coverUrl: cover });
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it('rn24 permite desactivar el comercio durante la validación en Storage y rechaza el cambio', async () => {
    const { merchant, confirm, getProfile, storage } = await setupImages();
    const previous = imagePath(merchant.id, 'cover');
    const current = imagePath(merchant.id, 'cover');
    await confirm('cover', previous).expect(200);
    storage.verifyUploadedImage.mockImplementationOnce(async () => {
      await db.update(merchants).set({ active: false }).where(eq(merchants.id, merchant.id));
      return { size: 1024, contentType: 'image/png' };
    });
    await confirm('cover', current).expect(404).expect('Content-Type', problem);
    const [saved] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
    expect(saved).toMatchObject({ active: false, coverUrl: previous });
    await getProfile().expect(404).expect('Content-Type', problem);
  });

  it('serializa reemplazos concurrentes y conserva el objeto que queda vigente', async () => {
    const { merchant, confirm, getProfile, storage } = await setupImages();
    const first = imagePath(merchant.id, 'logo');
    const second = imagePath(merchant.id, 'logo');
    await Promise.all([confirm('logo', first).expect(200), confirm('logo', second).expect(200)]);
    const [saved] = await db.select().from(merchants).where(eq(merchants.id, merchant.id));
    expect([first, second]).toContain(saved?.logoUrl);
    expect(storage.remove).not.toHaveBeenCalled();
    const profile = await getProfile().expect(200);
    expect(merchantProfileResponseSchema.parse(profile.body).logoUrl).toBe(
      storage.publicUrl(saved?.logoUrl ?? ''),
    );
  });
});
