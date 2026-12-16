import {
  adminMerchantDetailSchema,
  adminMerchantListResponseSchema,
  createMerchantResponseSchema,
} from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantMembers,
  merchants,
  merchantTypes,
  openingHours,
  redemptions,
  rewards,
  stampPrograms,
  users,
  verificationTokens,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createMailer } from '../../src/lib/mail/mailer.ts';
import type { MailMessage } from '../../src/lib/mail/transports.ts';
import { verifyPassword } from '../../src/lib/password-hasher.ts';
import { createImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import {
  createAdminMerchantRepository,
  createAdminMerchantTransaction,
} from '../../src/modules/admin/admin-merchants.repository.ts';
import { createAdminMerchantRouter } from '../../src/modules/admin/admin-merchants.routes.ts';
import { createAdminMerchantService } from '../../src/modules/admin/admin-merchants.service.ts';
import {
  createAuthRepository,
  createOwnerAccountTransaction,
} from '../../src/modules/auth/auth.repository.ts';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.ts';
import {
  createAuthService,
  createOwnerAccountService,
} from '../../src/modules/auth/auth.service.ts';
import { hashOpaqueAuthToken } from '../../src/modules/auth/auth-token.ts';
import { createMerchantImagesService } from '../../src/modules/merchants/merchants-images.service.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createMerchantRouter } from '../../src/modules/merchants/merchants.routes.ts';
import { createMerchantService } from '../../src/modules/merchants/merchants.service.ts';
import { createRedemptionCancellationRepository } from '../../src/modules/redemptions/redemptions-cancellation.repository.ts';
import { createRedemptionCancellationService } from '../../src/modules/redemptions/redemptions-cancellation.service.ts';
import { createMenuItem, createUser } from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const webOrigin = 'https://cartio.example.test';
const input = {
  name: 'Café del barrio',
  typeSlug: 'cafe',
  address: 'Calle del barrio 123',
  location: { longitude: -58.4, latitude: -34.6 },
  priceRange: 2,
  ownerEmail: 'dueno@example.test',
  openingHours: [{ dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' }],
};

beforeEach(async () => {
  await db.execute(sql`TRUNCATE TABLE merchant_types, users RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});
afterAll(async () => db.$client.end());

function setup(options: { failBeforeCommit?: boolean; failMail?: boolean } = {}) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const authenticate = requireAuth({
    verifyAccessToken: (token) => tokens.verify(token),
    findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
  });
  const deliveries: MailMessage[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() };
  const mailer = createMailer({
    logger,
    now,
    transport: {
      name: 'smtp',
      send(mail) {
        deliveries.push(mail);
        return options.failMail
          ? Promise.reject(new Error('Fallo simulado del transporte'))
          : Promise.resolve();
      },
    },
  });
  const storage = createImageStorage(null);
  const service = createAdminMerchantService(
    (operation) =>
      db.transaction(async (transaction) => {
        const result = await operation({
          merchants: createAdminMerchantTransaction(transaction),
          owners: createOwnerAccountService(createOwnerAccountTransaction(transaction), now),
          redemptions: createRedemptionCancellationService(
            createRedemptionCancellationRepository(transaction),
          ),
        });
        if (options.failBeforeCommit) throw new Error('Fallo simulado antes del commit');
        return result;
      }),
    {
      repository: createAdminMerchantRepository(db),
      storage,
      logger,
      now,
    },
  );
  const admin = createAdminMerchantRouter({ service, mailer, webOrigin, authenticate });
  const auth = createAuthRouter({
    service: createAuthService({ repository: authRepository, now }),
    mailer,
    webOrigin,
    authenticate,
  });
  const merchantRepository = createMerchantRepository(db);
  const merchantsRouter = createMerchantRouter(
    createMerchantService(merchantRepository, storage, now),
    authenticate,
    createMerchantImagesService({
      repository: merchantRepository,
      storage,
      consumePhotoQuota: () => {},
      now,
    }),
  );
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      admin,
      auth,
      merchants: merchantsRouter,
    }),
  );
  return {
    clock,
    deliveries,
    logger,
    mailer,
    http,
    tokenFor: (user: typeof users.$inferSelect) =>
      tokens.sign({
        userId: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      }),
    create(authorization: string, body: object = input) {
      return http
        .post('/api/v1/admin/merchants')
        .set('Authorization', `Bearer ${authorization}`)
        .send(body);
    },
  };
}

async function adminAuthorization(context: ReturnType<typeof setup>) {
  return context.tokenFor(await createUser(db, { role: 'admin' }));
}

async function firstWelcome(context: ReturnType<typeof setup>) {
  await context.mailer.drain();
  expect(context.deliveries).toHaveLength(1);
  const mail = context.deliveries[0];
  const token = mail?.text.match(/\/definir-contrasena#token=([\w-]{43})/)?.[1];
  if (!mail || !token) throw new Error('Falta el enlace de bienvenida');
  return { mail, token };
}

describe('alta administrativa de comercios', () => {
  it('rn20 publica el comercio, crea el programa, registra un dueño y permite que defina su contraseña', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const response = await context
      .create(admin, { ...input, ownerEmail: ' DUENO@EXAMPLE.TEST ' })
      .expect(201);
    const created = createMerchantResponseSchema.parse(response.body);
    expect(created).toMatchObject({
      slug: 'cafe-del-barrio',
      active: true,
      stampExpirationDays: 180,
    });
    const [owner] = await db.select().from(users).where(eq(users.id, created.ownerId));
    expect(owner).toMatchObject({
      email: input.ownerEmail,
      name: 'Responsable del comercio',
      role: 'customer',
      emailVerifiedAt: null,
      termsAcceptedAt: null,
    });
    expect(owner?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(await db.select().from(merchants)).toMatchObject([
      {
        id: created.id,
        name: input.name,
        typeSlug: input.typeSlug,
        address: input.address,
        priceRange: input.priceRange,
        active: true,
        location: { x: input.location.longitude, y: input.location.latitude },
      },
    ]);
    expect(await db.select().from(openingHours)).toMatchObject([
      { merchantId: created.id, dayOfWeek: 6, opensAt: '20:00:00', closesAt: '02:00:00' },
    ]);
    expect(await db.select().from(stampPrograms)).toMatchObject([
      { merchantId: created.id, expirationDays: 180 },
    ]);
    expect(await db.select().from(merchantMembers)).toMatchObject([
      { merchantId: created.id, userId: created.ownerId, role: 'owner' },
    ]);

    const { mail, token } = await firstWelcome(context);
    expect(mail.to).toBe(input.ownerEmail);
    expect(mail.text).toContain(input.name);
    expect(await db.select().from(verificationTokens)).toMatchObject([
      {
        userId: created.ownerId,
        tokenHash: hashOpaqueAuthToken(token),
        type: 'email_verification',
        expiresAt: new Date(context.clock.now().getTime() + 24 * 60 * 60_000),
      },
    ]);
    const newPassword = 'contraseña nueva de prueba';
    await context.http.post('/api/v1/auth/verify-email').send({ token, newPassword }).expect(204);
    const [verified] = await db.select().from(users).where(eq(users.id, created.ownerId));
    expect(verified?.emailVerifiedAt).toEqual(context.clock.now());
    if (!verified) throw new Error('Falta el dueño verificado');
    expect(await verifyPassword(verified.passwordHash, newPassword)).toBe(true);
    await context.http.post('/api/v1/auth/verify-email').send({ token, newPassword }).expect(400);
  });

  it('rn20 reutiliza una cuenta verificada, conserva sus credenciales y asigna un slug distinto si colisiona', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const owner = await createUser(db, {
      email: input.ownerEmail,
      emailVerifiedAt: context.clock.now(),
    });
    const [first, second] = await Promise.all([
      context.create(admin).expect(201),
      context.create(admin).expect(201),
    ]);
    const created = [first, second].map((response) =>
      createMerchantResponseSchema.parse(response.body),
    );
    expect(new Set(created.map(({ slug }) => slug)).size).toBe(2);
    expect(created.map(({ ownerId }) => ownerId)).toEqual([owner.id, owner.id]);
    expect(await db.select().from(users).where(eq(users.id, owner.id))).toEqual([owner]);
    expect(await db.select().from(merchantMembers)).toHaveLength(2);
    expect(await db.select().from(verificationTokens)).toHaveLength(0);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(0);
  });

  it('rn20 envía la bienvenida a un cliente existente sin verificar y conserva la cuenta hasta confirmar', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const owner = await createUser(db, { email: input.ownerEmail });
    const response = await context.create(admin).expect(201);
    expect(createMerchantResponseSchema.parse(response.body).ownerId).toBe(owner.id);
    expect(await db.select().from(users).where(eq(users.email, input.ownerEmail))).toEqual([owner]);
    expect((await firstWelcome(context)).mail.to).toBe(owner.email);
  });

  it('rn20 reutiliza la cuenta si dos altas simultáneas indican el mismo email nuevo', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const [first, second] = await Promise.all([
      context.create(admin).expect(201),
      context.create(admin, { ...input, name: 'Otro café del barrio' }).expect(201),
    ]);
    const ownerId = createMerchantResponseSchema.parse(first.body).ownerId;
    expect(createMerchantResponseSchema.parse(second.body).ownerId).toBe(ownerId);
    expect(
      await db.select({ id: users.id }).from(users).where(eq(users.email, input.ownerEmail)),
    ).toEqual([{ id: ownerId }]);
    expect(await db.select().from(merchantMembers)).toHaveLength(2);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(2);
  });

  it('rn20 exige sesión de admin y rn27 rechaza un admin como dueño sin crear datos', async () => {
    const context = setup();
    const admin = await createUser(db, { role: 'admin', email: input.ownerEmail });
    const customer = await createUser(db);
    await context.http.post('/api/v1/admin/merchants').send(input).expect(401);
    await context.create(await context.tokenFor(customer)).expect(403);
    const response = await context.create(await context.tokenFor(admin)).expect(409);
    expect(response.body).toMatchObject({ code: 'admin_cannot_own_merchant' });
    expect(await db.select().from(merchants)).toHaveLength(0);
    expect(await db.select().from(merchantMembers)).toHaveLength(0);
    expect(await db.select().from(verificationTokens)).toHaveLength(0);
  });

  it('rn20 valida los campos obligatorios y rechaza horarios superpuestos', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    for (const field of Object.keys(input)) {
      const partial: Record<string, unknown> = { ...input };
      delete partial[field];
      await context.create(admin, partial).expect(400);
    }
    for (const invalid of [
      { ...input, openingHours: [] },
      { ...input, location: { latitude: 91, longitude: 0 } },
      { ...input, priceRange: 5 },
      { ...input, typeSlug: 'ferreteria' },
      { ...input, typeSlug: 'bakery' },
      {
        ...input,
        openingHours: [
          ...input.openingHours,
          { dayOfWeek: 0, opensAt: '01:00', closesAt: '03:00' },
        ],
      },
    ])
      await context.create(admin, invalid).expect(400);
    expect(await db.select().from(merchants)).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.email, input.ownerEmail))).toHaveLength(0);
  });

  it('rn20 revierte cuenta, token, comercio, horarios, programa y membresía si falla el alta', async () => {
    const context = setup({ failBeforeCommit: true });
    await context.create(await adminAuthorization(context)).expect(500);
    expect(await db.select().from(users).where(eq(users.email, input.ownerEmail))).toHaveLength(0);
    expect(await db.select().from(verificationTokens)).toHaveLength(0);
    expect(await db.select().from(merchants)).toHaveLength(0);
    expect(await db.select().from(openingHours)).toHaveLength(0);
    expect(await db.select().from(stampPrograms)).toHaveLength(0);
    expect(await db.select().from(merchantMembers)).toHaveLength(0);
    await context.mailer.drain();
    expect(context.deliveries).toHaveLength(0);
  });

  it('rn20 conserva el alta confirmada si falla el transporte del correo', async () => {
    const context = setup({ failMail: true });
    await context.create(await adminAuthorization(context)).expect(201);
    await context.mailer.drain();
    expect(context.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ event: 'mail.failed' }),
      expect.any(String),
    );
    expect(await db.select().from(merchants)).toHaveLength(1);
    expect(await db.select().from(verificationTokens)).toHaveLength(1);
  });
});

describe('administración de comercios (#48)', () => {
  it('hu26 exige rol admin, valida UUIDs y devuelve 404 si el comercio no existe', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const customer = await context.tokenFor(
      await createUser(db, { emailVerifiedAt: context.clock.now() }),
    );
    const missingId = '00000000-0000-4000-8000-000000000999';

    await context.http.get('/api/v1/admin/merchants').expect(401);
    await context.http
      .get('/api/v1/admin/merchants')
      .set('Authorization', `Bearer ${customer}`)
      .expect(403);
    await context.http
      .patch(`/api/v1/admin/merchants/${missingId}`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ name: 'Otro' })
      .expect(403);
    await context.http
      .post(`/api/v1/admin/merchants/${missingId}/transfer`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ ownerEmail: 'otro@example.test' })
      .expect(403);
    await context.http
      .post(`/api/v1/admin/merchants/${missingId}/deactivate`)
      .set('Authorization', `Bearer ${customer}`)
      .expect(403);

    await context.http
      .get('/api/v1/admin/merchants/no-es-uuid')
      .set('Authorization', `Bearer ${admin}`)
      .expect(400);
    await context.http
      .get(`/api/v1/admin/merchants/${missingId}`)
      .set('Authorization', `Bearer ${admin}`)
      .expect(404);
    await context.http
      .patch(`/api/v1/admin/merchants/${missingId}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ name: 'Otro' })
      .expect(404);
    await context.http
      .post(`/api/v1/admin/merchants/${missingId}/deactivate`)
      .set('Authorization', `Bearer ${admin}`)
      .expect(404);
  });

  it('hu26 lista comercios incluidos los desactivados, filtra y pagina por cursor', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const first = createMerchantResponseSchema.parse(
      (
        await context
          .create(admin, { ...input, name: 'Café Aurora', ownerEmail: 'a@example.test' })
          .expect(201)
      ).body,
    );
    context.clock.advance(1000);
    const second = createMerchantResponseSchema.parse(
      (
        await context
          .create(admin, { ...input, name: 'Café Bruma', ownerEmail: 'b@example.test' })
          .expect(201)
      ).body,
    );

    await context.http
      .post(`/api/v1/admin/merchants/${first.id}/deactivate`)
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);

    const all = adminMerchantListResponseSchema.parse(
      (
        await context.http
          .get('/api/v1/admin/merchants?limit=1')
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(all.items).toHaveLength(1);
    expect(all.items[0]?.id).toBe(second.id);
    expect(all.nextCursor).toBeTruthy();
    expect(all.counts).toEqual({ active: 1, inactive: 1 });

    const next = adminMerchantListResponseSchema.parse(
      (
        await context.http
          .get(`/api/v1/admin/merchants?limit=1&cursor=${all.nextCursor}`)
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(next.items.map((item) => item.id)).toEqual([first.id]);
    expect(next.items[0]?.active).toBe(false);
    expect(next.nextCursor).toBeNull();
    expect(next.counts).toEqual(all.counts);

    const onlyInactive = adminMerchantListResponseSchema.parse(
      (
        await context.http
          .get('/api/v1/admin/merchants?active=false&search=aurora')
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(onlyInactive.items).toHaveLength(1);
    expect(onlyInactive.items[0]?.id).toBe(first.id);
    expect(onlyInactive.counts).toEqual({ active: 0, inactive: 1 });
    const byAddress = adminMerchantListResponseSchema.parse(
      (
        await context.http
          .get(`/api/v1/admin/merchants?search=${encodeURIComponent(input.address)}&active=false`)
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(byAddress.items.map((item) => item.id)).toEqual([first.id]);
    expect(byAddress.counts).toEqual({ active: 1, inactive: 1 });
  });

  it('hu26 permite ver el detalle y editar un comercio incluso desactivado con auditoría', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const created = createMerchantResponseSchema.parse(
      (await context.create(admin).expect(201)).body,
    );

    await context.http
      .post(`/api/v1/admin/merchants/${created.id}/deactivate`)
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);

    const detail = adminMerchantDetailSchema.parse(
      (
        await context.http
          .get(`/api/v1/admin/merchants/${created.id}`)
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(detail.active).toBe(false);
    expect(detail.slug).toBe(created.slug);

    const updated = adminMerchantDetailSchema.parse(
      (
        await context.http
          .patch(`/api/v1/admin/merchants/${created.id}`)
          .set('Authorization', `Bearer ${admin}`)
          .send({
            name: 'Café Editado',
            priceRange: 4,
            openingHours: [{ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' }],
          })
          .expect(200)
      ).body,
    );
    expect(updated.name).toBe('Café Editado');
    expect(updated.slug).toBe(created.slug);
    expect(updated.priceRange).toBe(4);
    expect(updated.openingHours).toEqual([{ dayOfWeek: 1, opensAt: '09:00', closesAt: '18:00' }]);
    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.merchant_updated',
        merchantId: created.id,
        fields: ['name', 'openingHours', 'priceRange'],
      }),
      expect.any(String),
    );
  });

  it('rn20 y rn27 transfieren el comercio a otro usuario verificado no admin y quitan al dueño anterior', async () => {
    const context = setup();
    const adminUser = await createUser(db, { role: 'admin', email: 'otro-admin@example.test' });
    const admin = await context.tokenFor(adminUser);
    const oldOwner = await createUser(db, {
      email: 'viejo@example.test',
      emailVerifiedAt: context.clock.now(),
    });
    const newOwner = await createUser(db, {
      email: 'nuevo@example.test',
      emailVerifiedAt: context.clock.now(),
    });
    const unverified = await createUser(db, { email: 'sinverif@example.test' });
    const created = createMerchantResponseSchema.parse(
      (await context.create(admin, { ...input, ownerEmail: oldOwner.email }).expect(201)).body,
    );

    // El nuevo dueño era empleado del mismo comercio: al transferir pasa a owner sin duplicarse.
    await db.insert(merchantMembers).values({
      merchantId: created.id,
      userId: newOwner.id,
      role: 'staff',
    });

    await context.http
      .post(`/api/v1/admin/merchants/${created.id}/transfer`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ ownerEmail: adminUser.email })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'admin_cannot_own_merchant' }));

    await context.http
      .post(`/api/v1/admin/merchants/${created.id}/transfer`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ ownerEmail: unverified.email })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'owner_unavailable' }));

    await context.http
      .post(`/api/v1/admin/merchants/${created.id}/transfer`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ ownerEmail: oldOwner.email })
      .expect(409)
      .expect(({ body }) => expect(body).toMatchObject({ code: 'already_merchant_owner' }));

    const transferred = adminMerchantDetailSchema.parse(
      (
        await context.http
          .post(`/api/v1/admin/merchants/${created.id}/transfer`)
          .set('Authorization', `Bearer ${admin}`)
          .send({ ownerEmail: ` ${newOwner.email.toUpperCase()} ` })
          .expect(200)
      ).body,
    );
    expect(transferred.owner).toMatchObject({ id: newOwner.id, email: newOwner.email });

    const members = await db
      .select()
      .from(merchantMembers)
      .where(eq(merchantMembers.merchantId, created.id));
    expect(members).toEqual([expect.objectContaining({ userId: newOwner.id, role: 'owner' })]);

    // El dueño anterior ya no puede operar el panel del comercio.
    await context.http
      .patch(`/api/v1/merchants/${created.id}`)
      .set('Authorization', `Bearer ${await context.tokenFor(oldOwner)}`)
      .send({ description: 'Intento luego de transferir' })
      .expect(404);

    // El nuevo dueño sí puede operar.
    await context.http
      .patch(`/api/v1/merchants/${created.id}`)
      .set('Authorization', `Bearer ${await context.tokenFor(newOwner)}`)
      .send({ description: 'Ahora soy el dueño' })
      .expect(200);

    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.merchant_transferred',
        adminId: adminUser.id,
        merchantId: created.id,
        previousOwnerId: oldOwner.id,
        newOwnerId: newOwner.id,
      }),
      expect.any(String),
    );
  });

  it('rn24 al desactivar oculta la ficha, bloquea al dueño, cancela canjes pendientes y permite reactivar', async () => {
    const context = setup();
    const admin = await adminAuthorization(context);
    const owner = await createUser(db, {
      email: 'dueno-activo@example.test',
      emailVerifiedAt: context.clock.now(),
    });
    const customer = await createUser(db, {
      email: 'cliente@example.test',
      emailVerifiedAt: context.clock.now(),
    });
    const created = createMerchantResponseSchema.parse(
      (await context.create(admin, { ...input, ownerEmail: owner.email }).expect(201)).body,
    );
    const item = await createMenuItem(db, created.id);
    const [reward] = await db
      .insert(rewards)
      .values({
        merchantId: created.id,
        menuItemId: item.id,
        name: 'Café gratis',
        stampCost: 5,
      })
      .returning();
    if (!reward) throw new Error('No se pudo crear la recompensa');
    const [pendingRedemption] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: created.id,
        rewardId: reward.id,
        stampCost: 5,
        code: '123456',
        status: 'pending',
        createdAt: context.clock.now(),
        expiresAt: new Date(context.clock.now().getTime() + 15 * 60_000),
      })
      .returning();
    if (!pendingRedemption) throw new Error('No se pudo crear el canje');

    const deactivated = adminMerchantDetailSchema.parse(
      (
        await context.http
          .post(`/api/v1/admin/merchants/${created.id}/deactivate`)
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(deactivated.active).toBe(false);

    // Repetir desactivación responde 409.
    await context.http
      .post(`/api/v1/admin/merchants/${created.id}/deactivate`)
      .set('Authorization', `Bearer ${admin}`)
      .expect(409);

    // Ficha pública y panel del dueño dejan de responder (RN-24).
    await context.http.get(`/api/v1/merchants/${created.slug}`).expect(404);
    await context.http
      .patch(`/api/v1/merchants/${created.id}`)
      .set('Authorization', `Bearer ${await context.tokenFor(owner)}`)
      .send({ description: 'Panel bloqueado' })
      .expect(404);

    // El canje pendiente quedó cancelado.
    const [cancelled] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, pendingRedemption.id));
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelledAt: context.clock.now() });

    expect(context.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.merchant_deactivated',
        merchantId: created.id,
        cancelledRedemptionsCount: 1,
      }),
      expect.any(String),
    );

    // Reactivar devuelve el comercio sin restituir los canjes cancelados.
    const reactivated = adminMerchantDetailSchema.parse(
      (
        await context.http
          .post(`/api/v1/admin/merchants/${created.id}/reactivate`)
          .set('Authorization', `Bearer ${admin}`)
          .expect(200)
      ).body,
    );
    expect(reactivated.active).toBe(true);
    await context.http.get(`/api/v1/merchants/${created.slug}`).expect(200);
    await context.http
      .patch(`/api/v1/merchants/${created.id}`)
      .set('Authorization', `Bearer ${await context.tokenFor(owner)}`)
      .send({ description: 'Panel rehabilitado' })
      .expect(200);
    const [stillCancelled] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, pendingRedemption.id));
    expect(stillCancelled?.status).toBe('cancelled');
  });
});
