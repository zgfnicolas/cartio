import { merchantProfileResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { merchantTypes, openingHours, type users } from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import type { ImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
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

// El reloj arranca en 2026-01-01T12:00Z: jueves 09:00 en Argentina.
const THURSDAY = 4;

function setup() {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const repository = createMerchantRepository(db);
  const storage: Pick<
    ImageStorage,
    'publicUrl' | 'createSignedUpload' | 'verifyUploadedImage' | 'remove'
  > = {
    publicUrl: vi.fn((path: string) => `https://storage.example.test/${path}`),
    createSignedUpload: vi.fn(),
    verifyUploadedImage: vi.fn(),
    remove: vi.fn(),
  };
  const service = createMerchantService(repository, storage, now);
  const router = createMerchantRouter(
    service,
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
    createMerchantImagesService({
      repository,
      storage,
      consumePhotoQuota: vi.fn(),
      now,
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
  };
}

async function ownerOf(merchantId: string, context: ReturnType<typeof setup>) {
  const user = await createUser(db, { emailVerifiedAt: context.clock.now() });
  await createMerchantMember(db, merchantId, { userId: user.id, role: 'owner' });
  return { user, token: await context.tokenFor(user) };
}

const putHours = (
  context: ReturnType<typeof setup>,
  merchantId: string,
  token: string,
  hours: object[],
) =>
  context.http
    .put(`${root}/${merchantId}/hours`)
    .set('Authorization', `Bearer ${token}`)
    .send({ openingHours: hours });

const storedHours = async (merchantId: string) => {
  const rows = await db
    .select({
      dayOfWeek: openingHours.dayOfWeek,
      opensAt: openingHours.opensAt,
      closesAt: openingHours.closesAt,
    })
    .from(openingHours)
    .where(eq(openingHours.merchantId, merchantId));
  return rows.map(({ dayOfWeek, opensAt, closesAt }) => ({
    dayOfWeek,
    opensAt: opensAt.slice(0, 5),
    closesAt: closesAt.slice(0, 5),
  }));
};

describe('horarios del comercio', () => {
  it('rn41 reemplaza la semana completa y la ficha la expone ordenada', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    const week = [
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: THURSDAY, opensAt: '18:00', closesAt: '23:00' },
    ];
    const response = await putHours(context, merchant.id, token, week).expect(200);
    const profile = merchantProfileResponseSchema.parse(response.body);
    expect(profile.openingHours).toEqual([
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: THURSDAY, opensAt: '18:00', closesAt: '23:00' },
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
    ]);
    // Jueves 09:00 en Argentina: abierto por la franja de la mañana.
    expect(profile.openNow).toBe(true);

    const ficha = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(ficha.body).toEqual(profile);
    expect(await storedHours(merchant.id)).toHaveLength(3);
  });

  it('rn41 abierto ahora sigue al reloj: al cierre exacto ya está cerrado y de madrugada mira la nocturna de ayer', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
    ]).expect(200);

    // Jueves 13:00 en punto en Argentina (16:00 UTC): el cierre es exclusivo.
    context.clock.set(new Date('2026-01-01T16:00:00Z'));
    const atClosing = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(atClosing.body).openNow).toBe(false);

    // Domingo 01:30 en Argentina (2026-01-04T04:30Z): abierto por la nocturna del sábado.
    context.clock.set(new Date('2026-01-04T04:30:00Z'));
    const atDawn = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(atDawn.body).openNow).toBe(true);

    // Domingo 02:00 en punto (05:00 UTC): la nocturna ya terminó.
    context.clock.set(new Date('2026-01-04T05:00:00Z'));
    const afterClosing = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(afterClosing.body).openNow).toBe(false);
  });

  it('rn41 la lista vacía deja al comercio siempre cerrado y borra las franjas anteriores', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
    ]).expect(200);

    const response = await putHours(context, merchant.id, token, []).expect(200);
    const profile = merchantProfileResponseSchema.parse(response.body);
    // Jueves 09:00: antes estaba abierto por la franja de la mañana.
    expect(profile.openingHours).toEqual([]);
    expect(profile.openNow).toBe(false);
    expect(await storedHours(merchant.id)).toEqual([]);
  });

  it('rn41 dos reemplazos seguidos dejan solo las franjas del último', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: 1, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: 2, opensAt: '08:00', closesAt: '13:00' },
    ]).expect(200);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: 3, opensAt: '18:00', closesAt: '23:00' },
    ]).expect(200);
    expect(await storedHours(merchant.id)).toEqual([
      { dayOfWeek: 3, opensAt: '18:00', closesAt: '23:00' },
    ]);
  });

  it('rn41 dos reemplazos concurrentes no mezclan sus franjas', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    const morning = [
      { dayOfWeek: 1, opensAt: '08:00', closesAt: '13:00' },
      { dayOfWeek: 2, opensAt: '08:00', closesAt: '13:00' },
    ];
    const night = [{ dayOfWeek: 5, opensAt: '20:00', closesAt: '02:00' }];
    await Promise.all([
      putHours(context, merchant.id, token, morning).expect(200),
      putHours(context, merchant.id, token, night).expect(200),
    ]);
    const sortByDay = (rows: { dayOfWeek: number }[]) =>
      [...rows].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    expect([morning, night]).toContainEqual(sortByDay(await storedHours(merchant.id)));
  });

  it('rn41 las 24 h se guardan y abren todo el día', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: THURSDAY, opensAt: '00:00', closesAt: '00:00' },
    ]).expect(200);
    // Jueves 09:00 y jueves 23:59: abierto; viernes 00:00: cerrado.
    const morning = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(morning.body).openNow).toBe(true);
    context.clock.set(new Date('2026-01-02T02:59:00Z'));
    const lateNight = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(lateNight.body).openNow).toBe(true);
    context.clock.set(new Date('2026-01-02T03:00:00Z'));
    const friday = await context.http.get(`${root}/${merchant.slug}`).expect(200);
    expect(merchantProfileResponseSchema.parse(friday.body).openNow).toBe(false);
  });

  it('rn41 rechaza superpuestas del mismo día y con la nocturna del día anterior sin tocar la base', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const { token } = await ownerOf(merchant.id, context);
    await putHours(context, merchant.id, token, [
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
    ]).expect(200);
    const invalid = [
      [
        { dayOfWeek: 2, opensAt: '09:00', closesAt: '11:00' },
        { dayOfWeek: 2, opensAt: '10:00', closesAt: '12:00' },
      ],
      // Domingo 01:30 choca con la cola de la nocturna del sábado.
      [
        { dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' },
        { dayOfWeek: 0, opensAt: '01:30', closesAt: '03:00' },
      ],
      // Las 24 h chocan con cualquier franja del mismo día.
      [
        { dayOfWeek: 0, opensAt: '00:00', closesAt: '00:00' },
        { dayOfWeek: 0, opensAt: '09:00', closesAt: '12:00' },
      ],
      [{ dayOfWeek: 7, opensAt: '09:00', closesAt: '12:00' }],
      [{ dayOfWeek: 2, opensAt: '24:00', closesAt: '01:00' }],
    ];
    for (const openingHoursBody of invalid) {
      const response = await putHours(context, merchant.id, token, openingHoursBody)
        .expect(400)
        .expect('Content-Type', problem);
      expect(response.body, JSON.stringify(openingHoursBody)).toMatchObject({
        code: 'validation_failed',
      });
    }
    // Nada cambió: sigue la franja original.
    expect(await storedHours(merchant.id)).toEqual([
      { dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' },
    ]);
  });

  it('rn22 y rn24 solo un dueño verificado de ese comercio activo puede editar los horarios', async () => {
    const context = setup();
    const merchant = await createMerchant(db, { typeSlug: 'cafe' });
    const otherMerchant = await createMerchant(db, { typeSlug: 'cafe' });
    const inactive = await createMerchant(db, { typeSlug: 'cafe', active: false });
    const { user: owner, token } = await ownerOf(merchant.id, context);
    const hours = [{ dayOfWeek: THURSDAY, opensAt: '08:00', closesAt: '13:00' }];

    // Sin sesión.
    await context.http
      .put(`${root}/${merchant.id}/hours`)
      .send({ openingHours: hours })
      .expect(401)
      .expect('Content-Type', problem);

    // Empleado del comercio: no es dueño.
    const staff = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });
    await putHours(context, merchant.id, await context.tokenFor(staff), hours)
      .expect(403)
      .expect('Content-Type', problem);

    // Sin email verificado, aunque sea dueño.
    const unverified = await createUser(db);
    await createMerchantMember(db, otherMerchant.id, { userId: unverified.id, role: 'owner' });
    await putHours(context, otherMerchant.id, await context.tokenFor(unverified), hours).expect(
      403,
    );

    // El dueño de este comercio no puede tocar el de otro.
    await putHours(context, otherMerchant.id, token, hours).expect(404);

    // Un cliente sin membresía tampoco lo ve.
    const customer = await createUser(db, { emailVerifiedAt: context.clock.now() });
    await putHours(context, merchant.id, await context.tokenFor(customer), hours).expect(404);

    // El comercio desactivado no se puede editar, ni aunque el dueño siga vigente.
    await createMerchantMember(db, inactive.id, { userId: owner.id, role: 'owner' });
    await putHours(context, inactive.id, token, hours).expect(404);

    // Un admin nunca opera como miembro (RN-27).
    const admin = await createUser(db, {
      emailVerifiedAt: context.clock.now(),
      role: 'admin',
    });
    await putHours(context, merchant.id, await context.tokenFor(admin), hours).expect(404);

    expect(await storedHours(merchant.id)).toEqual([]);
  });
});
