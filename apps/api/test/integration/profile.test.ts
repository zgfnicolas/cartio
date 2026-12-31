import { randomUUID } from 'node:crypto';
import { photoUploadResponseSchema, profileResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import {
  createImageStorage,
  isImageContentType,
  MAX_IMAGE_BYTES,
  type ImageStorage,
} from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { ApiError } from '../../src/middlewares/problem.ts';
import { createProfileRepository } from '../../src/modules/auth/auth-profile.repository.ts';
import { createProfileRouter } from '../../src/modules/auth/auth-profile.routes.ts';
import { createProfileService } from '../../src/modules/auth/auth-profile.service.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { createTestSession, TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const resetSql = sql.raw('TRUNCATE TABLE "users", "merchant_types" RESTART IDENTITY CASCADE');
const PUBLIC_BASE = 'https://storage.example.test/object/public/images';
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

beforeEach(async () => db.execute(resetSql));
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
        uploadUrl: `https://storage.example.test/upload/${path}?token=tok`,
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
  return {
    storage,
    removed,
    upload: (path: string, size = 50_000, contentType = 'image/webp') =>
      objects.set(path, { size, contentType }),
  };
}

function setup(options: { storage?: ImageStorage } = {}) {
  const fake = createFakeStorage();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET });
  const authRepository = createAuthRepository(db);
  const rateLimits = createAccountRateLimits();
  const logger = { warn: vi.fn() };
  const profile = createProfileRouter({
    service: createProfileService({
      repository: createProfileRepository(db),
      storage: options.storage ?? fake.storage,
      consumePhotoQuota: (userId) => rateLimits.consumePhotoUpload(userId),
      logger,
    }),
    authenticate: requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId) => authRepository.findActivePrincipal(userId),
    }),
  });
  const app = createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile,
  });
  return { http: request(app), fake, logger };
}

async function signedIn(overrides: Parameters<typeof createUser>[1] = {}) {
  const user = await createUser(db, { name: 'Ana', ...overrides });
  const token = await createTestSession({
    userId: user.id,
    role: user.role,
    emailVerified: user.emailVerifiedAt !== null,
  });
  return { user, auth: `Bearer ${token}` };
}

async function storedPhoto(userId: string) {
  const [user] = await db
    .select({ photoUrl: users.photoUrl })
    .from(users)
    .where(eq(users.id, userId));
  return user?.photoUrl;
}

async function uploadAndConfirm(context: ReturnType<typeof setup>, auth: string) {
  const signed = await context.http
    .post('/api/v1/me/photo/upload-url')
    .set('Authorization', auth)
    .send({ contentType: 'image/webp' })
    .expect(201);
  const { path } = photoUploadResponseSchema.parse(signed.body);
  context.fake.upload(path);
  const confirmed = await context.http
    .put('/api/v1/me/photo')
    .set('Authorization', auth)
    .send({ path })
    .expect(200);
  return { path, profile: profileResponseSchema.parse(confirmed.body) };
}

const routes = [
  { method: 'get', path: '/api/v1/me', body: undefined },
  { method: 'patch', path: '/api/v1/me', body: { name: 'Otro' } },
  { method: 'post', path: '/api/v1/me/photo/upload-url', body: { contentType: 'image/png' } },
  { method: 'put', path: '/api/v1/me/photo', body: { path: 'avatars/x.png' } },
  { method: 'delete', path: '/api/v1/me/photo', body: undefined },
] as const;

function call(
  http: ReturnType<typeof setup>['http'],
  route: (typeof routes)[number],
  auth?: string,
) {
  const pending = http[route.method](route.path);
  if (auth) pending.set('Authorization', auth);
  return route.body ? pending.send(route.body) : pending;
}

describe('perfil del usuario', () => {
  it('sin sesión responde 401 en todas las rutas del perfil', async () => {
    const { http } = setup();
    for (const route of routes) {
      const response = await call(http, route).expect(401);
      expect(response.body, `${route.method} ${route.path}`).toMatchObject({
        code: 'unauthenticated',
      });
    }
  });

  it('rn23 un usuario dado de baja recibe 401 y su perfil no cambia', async () => {
    const { http } = setup();
    const { user, auth } = await signedIn();
    await db.update(users).set({ deactivatedAt: new Date() }).where(eq(users.id, user.id));
    for (const route of routes) await call(http, route, auth).expect(401);
    const [current] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, user.id));
    expect(current?.name).toBe('Ana');
  });

  it('rn22 un cliente sin verificar ve y edita su perfil', async () => {
    const { http } = setup();
    const { user, auth } = await signedIn();
    const seen = await http.get('/api/v1/me').set('Authorization', auth).expect(200);
    expect(profileResponseSchema.parse(seen.body)).toEqual({
      id: user.id,
      name: 'Ana',
      email: user.email,
      role: 'customer',
      emailVerified: false,
      sharedAccount: false,
      photoUrl: null,
    });
    expect(seen.headers['cache-control']).toBe('no-store');

    const edited = await http
      .patch('/api/v1/me')
      .set('Authorization', auth)
      .send({ name: '  Ana María  ' })
      .expect(200);
    expect(edited.body).toMatchObject({ name: 'Ana María' });
    const [current] = await db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, user.id));
    expect(current?.name).toBe('Ana María');
  });

  it('empleado, dueño y admin también ven y editan su perfil', async () => {
    const { http } = setup();
    const merchant = await createMerchant(db);
    const owner = await signedIn({ emailVerifiedAt: new Date() });
    const staff = await signedIn({ emailVerifiedAt: new Date() });
    await createMerchantMember(db, merchant.id, { userId: owner.user.id, role: 'owner' });
    await createMerchantMember(db, merchant.id, { userId: staff.user.id, role: 'staff' });
    const admin = await signedIn({ role: 'admin', emailVerifiedAt: new Date() });

    for (const { auth } of [owner, staff, admin]) {
      await http.get('/api/v1/me').set('Authorization', auth).expect(200);
      await http.patch('/api/v1/me').set('Authorization', auth).send({ name: 'Nuevo' }).expect(200);
    }
    const seen = await http.get('/api/v1/me').set('Authorization', admin.auth).expect(200);
    expect(seen.body).toMatchObject({ role: 'admin', name: 'Nuevo' });
  });

  it('rn22 no se puede cambiar el email ni mandar datos inválidos', async () => {
    const { http } = setup();
    const { user, auth } = await signedIn();
    const invalid = [
      { name: 'Ana', email: 'otra@example.test' },
      { email: 'otra@example.test' },
      { name: 'Ana', role: 'admin' },
      { name: '   ' },
      { name: 'a'.repeat(81) },
      {},
    ];
    for (const body of invalid) {
      const response = await http
        .patch('/api/v1/me')
        .set('Authorization', auth)
        .send(body)
        .expect(400);
      expect(response.body, JSON.stringify(body)).toMatchObject({ code: 'validation_failed' });
    }
    const [current] = await db
      .select({ email: users.email, role: users.role, name: users.name })
      .from(users)
      .where(eq(users.id, user.id));
    expect(current).toEqual({ email: user.email, role: 'customer', name: 'Ana' });
  });

  it('rn17 firma la subida a una ruta de avatars del usuario y rechaza otros tipos', async () => {
    const { http } = setup();
    const { user, auth } = await signedIn();
    for (const contentType of ['image/gif', 'image/svg+xml', 'text/html']) {
      await http
        .post('/api/v1/me/photo/upload-url')
        .set('Authorization', auth)
        .send({ contentType })
        .expect(400);
    }
    await http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/png', path: `avatars/${randomUUID()}/x.png` })
      .expect(400);

    const signed = await http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/jpeg' })
      .expect(201);
    const upload = photoUploadResponseSchema.parse(signed.body);
    expect(upload.path).toMatch(new RegExp(`^avatars/${user.id}/[0-9a-f-]{36}\\.jpg$`));
    expect(await storedPhoto(user.id)).toBeNull();
  });

  it('rn17 no acepta la ruta de otro usuario ni una que no firmó la API', async () => {
    const context = setup();
    const { user, auth } = await signedIn();
    const other = await signedIn();
    const { path: othersPath } = await uploadAndConfirm(context, other.auth);
    const foreign = [
      othersPath,
      `reviews/${user.id}/${randomUUID()}.webp`,
      `avatars/${user.id}/foto.webp`,
      `https://otro.example.test/avatars/${user.id}/${randomUUID()}.webp`,
    ];
    for (const path of foreign) {
      const response = await context.http
        .put('/api/v1/me/photo')
        .set('Authorization', auth)
        .send({ path })
        .expect(400);
      expect(response.body, path).toMatchObject({ code: 'invalid_photo_path' });
    }
    expect(await storedPhoto(user.id)).toBeNull();
    expect(await storedPhoto(other.user.id)).toBe(othersPath);
    expect(context.fake.removed).toEqual([]);
  });

  it('rn17 rechaza y borra una imagen de más de 2 MB o de otro tipo sin tocar la base', async () => {
    const context = setup();
    const { user, auth } = await signedIn();
    for (const [size, contentType] of [
      [MAX_IMAGE_BYTES + 1, 'image/webp'],
      [1000, 'text/html'],
    ] as const) {
      const signed = await context.http
        .post('/api/v1/me/photo/upload-url')
        .set('Authorization', auth)
        .send({ contentType: 'image/webp' })
        .expect(201);
      const { path } = photoUploadResponseSchema.parse(signed.body);
      context.fake.upload(path, size, contentType);
      const response = await context.http
        .put('/api/v1/me/photo')
        .set('Authorization', auth)
        .send({ path })
        .expect(400);
      expect(response.body).toMatchObject({ code: 'invalid_image' });
      expect(context.fake.removed).toContain(path);
    }
    const signed = await context.http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/webp' })
      .expect(201);
    await context.http
      .put('/api/v1/me/photo')
      .set('Authorization', auth)
      .send({ path: photoUploadResponseSchema.parse(signed.body).path })
      .expect(400, /invalid_image/);
    expect(await storedPhoto(user.id)).toBeNull();
  });

  it('las rutas de la foto validan el cuerpo con 400 validation_failed', async () => {
    const { http } = setup();
    const { auth } = await signedIn();
    const invalidPhoto = [
      { path: '' },
      { path: 'a'.repeat(201) },
      { path: `avatars/${randomUUID()}/${randomUUID()}.webp`, url: 'https://x' },
    ];
    for (const body of invalidPhoto) {
      const response = await http
        .put('/api/v1/me/photo')
        .set('Authorization', auth)
        .send(body)
        .expect(400);
      expect(response.body, JSON.stringify(body)).toMatchObject({ code: 'validation_failed' });
    }
    for (const body of [{}, { contentType: 'image/png', extra: 1 }]) {
      const response = await http
        .post('/api/v1/me/photo/upload-url')
        .set('Authorization', auth)
        .send(body)
        .expect(400);
      expect(response.body, JSON.stringify(body)).toMatchObject({ code: 'validation_failed' });
    }
  });

  it('dos confirmaciones a la vez dejan una sola foto y el archivo final no se borra', async () => {
    const context = setup();
    const { user, auth } = await signedIn();
    const signedOne = await context.http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/webp' })
      .expect(201);
    const signedTwo = await context.http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/webp' })
      .expect(201);
    const first = photoUploadResponseSchema.parse(signedOne.body).path;
    const second = photoUploadResponseSchema.parse(signedTwo.body).path;
    context.fake.upload(first);
    context.fake.upload(second);

    const confirm = (path: string) =>
      context.http.put('/api/v1/me/photo').set('Authorization', auth).send({ path });
    const [one, two] = await Promise.all([confirm(first), confirm(second)]);
    expect(one.status).toBe(200);
    expect(two.status).toBe(200);

    const winner = await storedPhoto(user.id);
    expect([first, second]).toContain(winner);
    expect(context.fake.removed).not.toContain(winner);
    // La perdedora quedó sin referencia y se borra.
    const loser = winner === first ? second : first;
    expect(context.fake.removed).toContain(loser);
  });

  it('rn17 guarda la ruta firmada, reemplaza la foto anterior y la quita', async () => {
    const context = setup();
    const { user, auth } = await signedIn();

    const first = await uploadAndConfirm(context, auth);
    expect(first.profile.photoUrl).toBe(`${PUBLIC_BASE}/${first.path}`);
    expect(await storedPhoto(user.id)).toBe(first.path);
    const seen = await context.http.get('/api/v1/me').set('Authorization', auth).expect(200);
    expect(seen.body).toMatchObject({ photoUrl: `${PUBLIC_BASE}/${first.path}` });

    const second = await uploadAndConfirm(context, auth);
    expect(await storedPhoto(user.id)).toBe(second.path);
    expect(context.fake.removed).toEqual([first.path]);

    await context.http.delete('/api/v1/me/photo').set('Authorization', auth).expect(204);
    expect(await storedPhoto(user.id)).toBeNull();
    expect(context.fake.removed).toEqual([first.path, second.path]);
    const cleared = await context.http.get('/api/v1/me').set('Authorization', auth).expect(200);
    expect(cleared.body).toMatchObject({ photoUrl: null });

    await context.http.delete('/api/v1/me/photo').set('Authorization', auth).expect(204);
    expect(context.fake.removed).toHaveLength(2);
  });

  it('rnf08 la foto 21 del día responde 429 con Retry-After', async () => {
    const { http } = setup();
    const { auth } = await signedIn();
    const sign = () =>
      http
        .post('/api/v1/me/photo/upload-url')
        .set('Authorization', auth)
        .send({ contentType: 'image/webp' });
    for (let count = 0; count < 20; count += 1) await sign().expect(201);
    const response = await sign().expect(429);
    expect(response.body).toMatchObject({ code: 'rate_limited' });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('sin Storage configurado, la foto responde 503 y el resto del perfil funciona', async () => {
    const { http } = setup({ storage: createImageStorage(null) });
    const { auth } = await signedIn();
    await http.get('/api/v1/me').set('Authorization', auth).expect(200);
    const response = await http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/webp' })
      .expect(503);
    expect(response.body).toMatchObject({ code: 'storage_not_configured' });
  });

  it('sin Storage configurado, quien ya tiene foto igual ve y edita su perfil', async () => {
    const { http } = setup({ storage: createImageStorage(null) });
    const { user, auth } = await signedIn();
    const path = `avatars/${user.id}/${randomUUID()}.webp`;
    await db.update(users).set({ photoUrl: path }).where(eq(users.id, user.id));
    const seen = await http.get('/api/v1/me').set('Authorization', auth).expect(200);
    expect(seen.body).toMatchObject({ photoUrl: null });
    await http.patch('/api/v1/me').set('Authorization', auth).send({ name: 'Ana' }).expect(200);
    // Quitar la foto no pide nada de Storage si no tiene que borrar archivos.
    await http.delete('/api/v1/me/photo').set('Authorization', auth).expect(204);
    expect(await storedPhoto(user.id)).toBeNull();
  });

  it('si Storage no responde, firmar la subida da 503 storage_unavailable', async () => {
    const unavailable: ImageStorage = {
      createSignedUpload: () =>
        Promise.reject(new ApiError(503, 'storage_unavailable', 'No responde')),
      getUploadedObject: () =>
        Promise.reject(new ApiError(503, 'storage_unavailable', 'No responde')),
      verifyUploadedImage: () =>
        Promise.reject(new ApiError(503, 'storage_unavailable', 'No responde')),
      remove: () => Promise.reject(new ApiError(503, 'storage_unavailable', 'No responde')),
      publicUrl: () => `${PUBLIC_BASE}/x`,
    };
    const context = setup({ storage: unavailable });
    const { user, auth } = await signedIn();
    const signed = await context.http
      .post('/api/v1/me/photo/upload-url')
      .set('Authorization', auth)
      .send({ contentType: 'image/webp' })
      .expect(503);
    expect(signed.body).toMatchObject({ code: 'storage_unavailable' });
    const path = `avatars/${user.id}/${randomUUID()}.webp`;
    const confirmed = await context.http
      .put('/api/v1/me/photo')
      .set('Authorization', auth)
      .send({ path })
      .expect(503);
    expect(confirmed.body).toMatchObject({ code: 'storage_unavailable' });

    // Quitar la foto no falla aunque no se pueda borrar el archivo: queda huérfano y se loguea.
    await db.update(users).set({ photoUrl: path }).where(eq(users.id, user.id));
    await context.http.delete('/api/v1/me/photo').set('Authorization', auth).expect(204);
    expect(await storedPhoto(user.id)).toBeNull();
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'profile.photo_cleanup_failed' }),
      expect.anything(),
    );
  });
});
