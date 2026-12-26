import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  assistantMemories,
  assistantMemorySettings,
  assistantQueries,
  favorites,
  idempotencyKeys,
  merchantMembers,
  redemptions,
  reviewPhotos,
  reviews,
  rewards,
  sessions,
  stamps,
  users,
  verificationTokens,
  visits,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { hashPassword } from '../../src/lib/password-hasher.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import {
  createDeactivationRepository,
  createDeactivationTransaction,
} from '../../src/modules/auth/auth-deactivation.repository.ts';
import { createDeactivationRouter } from '../../src/modules/auth/auth-deactivation.routes.ts';
import {
  createDeactivationService,
  type DeactivationContext,
} from '../../src/modules/auth/auth-deactivation.service.ts';
import { createRedemptionCancellationRepository } from '../../src/modules/redemptions/redemptions-cancellation.repository.ts';
import { createRedemptionCancellationService } from '../../src/modules/redemptions/redemptions-cancellation.service.ts';
import { createAuthRepository } from '../../src/modules/auth/auth.repository.ts';
import { createAuthSessionsRepository } from '../../src/modules/auth/auth-sessions.repository.ts';
import { createAuthSessionsService } from '../../src/modules/auth/auth-sessions.service.ts';
import { createAuthSessionsRouter } from '../../src/modules/auth/auth.routes.ts';
import { hashOpaqueAuthToken } from '../../src/modules/auth/auth-token.ts';
import {
  createMenuItem,
  createMerchant,
  createMerchantMember,
  createStamp,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';
import { TEST_JWT_SECRET } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const currentPassword = 'una contraseña válida de prueba';
const webOrigin = 'https://cartio.example.test';
const publicBase = 'https://storage.example.test/storage/v1/object/public/images';
let passwordHash: string;

beforeAll(async () => {
  passwordHash = await hashPassword(currentPassword);
});
beforeEach(async () => db.execute(sql`TRUNCATE TABLE users, merchant_types CASCADE`));
afterAll(async () => db.$client.end());

function setup(
  runTransaction?: <T>(operation: (context: DeactivationContext) => Promise<T>) => Promise<T>,
) {
  const clock = new TestClock();
  const now = () => clock.now();
  const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now });
  const authRepository = createAuthRepository(db, now);
  const deactivationRepository = createDeactivationRepository(db);
  const defaultTransaction = <T>(operation: (context: DeactivationContext) => Promise<T>) =>
    db.transaction((tx) =>
      operation({
        deactivation: createDeactivationTransaction(tx),
        redemptions: createRedemptionCancellationService(
          createRedemptionCancellationRepository(tx),
        ),
      }),
    );
  const logger = { warn: vi.fn(), info: vi.fn() };
  const storage = {
    publicUrl: (path: string) => `${publicBase}/${path}`,
    remove: vi.fn<(paths: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
  };
  const profile = createDeactivationRouter(
    createDeactivationService({
      findCredentials: (userId) => deactivationRepository.findCredentials(userId),
      transaction: runTransaction ?? defaultTransaction,
      storage,
      logger,
      now,
    }),
    requireAuth({
      verifyAccessToken: (token) => tokens.verify(token),
      findActivePrincipal: (userId, claims) => authRepository.findActivePrincipal(userId, claims),
    }),
  );
  const auth = createAuthSessionsRouter({
    service: createAuthSessionsService({
      repository: createAuthSessionsRepository(db),
      signAccessToken: (principal) => tokens.sign(principal),
      refreshTokenTtlDays: 7,
      logger,
      now,
    }),
    webOrigin,
    now,
  });
  const http = request(
    createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => Promise.resolve(),
      profile,
      auth,
    }),
  );
  return {
    clock,
    now,
    tokens,
    storage,
    logger,
    http,
    deactivate: (token: string, input: object = { currentPassword, reviews: 'keep' }) =>
      http.post('/api/v1/me/deactivate').set('Authorization', `Bearer ${token}`).send(input),
  };
}

async function readUser(userId: string) {
  const [account] = await db.select().from(users).where(eq(users.id, userId));
  return account;
}

async function createReview(
  customerId: string,
  merchantId: string,
  staffId: string,
  clock: TestClock,
) {
  const visit = await createVisit(db, {
    customerId,
    merchantId,
    staffId,
    clock,
    businessDate: '2026-01-01',
  });
  const [review] = await db
    .insert(reviews)
    .values({
      customerId,
      merchantId,
      visitId: visit.id,
      body: 'El café estaba bien preparado, el salón era tranquilo y nos atendieron enseguida. Volvería con mi familia.',
      overall: 4,
    })
    .returning();
  if (!review) throw new Error('Falta la reseña de prueba');
  const path = `reviews/${review.id}/${randomUUID()}.jpg`;
  await db.insert(reviewPhotos).values({ reviewId: review.id, url: `${publicBase}/${path}` });
  return { review, visit, path };
}

describe('baja del cliente (RN-23)', () => {
  it('confirma la contraseña y rechaza la baja del dueño sin cambiar datos', async () => {
    const context = setup();
    const merchant = await createMerchant(db);
    const owner = await createUser(db, { passwordHash });
    await createMerchantMember(db, merchant.id, { userId: owner.id, role: 'owner' });
    const token = await context.tokens.sign({
      userId: owner.id,
      role: 'customer',
      emailVerified: false,
    });
    await context.http
      .post('/api/v1/me/deactivate')
      .send({ currentPassword, reviews: 'keep' })
      .expect(401);
    await context.deactivate(token, { currentPassword }).expect(400);
    const wrong = await context
      .deactivate(token, { currentPassword: 'incorrecta', reviews: 'delete' })
      .expect(403);
    expect(wrong.body).toMatchObject({ code: 'incorrect_password' });
    const refused = await context.deactivate(token).expect(409);
    expect(refused.body).toMatchObject({ code: 'merchant_owner' });
    expect(await readUser(owner.id)).toEqual(owner);
    const admin = await createUser(db, { role: 'admin', passwordHash });
    const adminToken = await context.tokens.sign({
      userId: admin.id,
      role: 'admin',
      emailVerified: false,
    });
    await context.deactivate(adminToken).expect(403);
  });

  it('rn23 anonimiza, cancela pendientes, vence sellos y bloquea de inmediato refresh y access', async () => {
    const context = setup();
    const avatarOwner = randomUUID();
    const avatarPath = `avatars/${avatarOwner}/${randomUUID()}.webp`;
    const user = await createUser(db, {
      id: avatarOwner,
      passwordHash,
      photoUrl: avatarPath,
      preferences: { fixture: true },
    });
    const staff = await createUser(db);
    const merchant = await createMerchant(db);
    const item = await createMenuItem(db, merchant.id);
    const [reward] = await db
      .insert(rewards)
      .values({
        merchantId: merchant.id,
        menuItemId: item.id,
        name: 'Canje de prueba',
        stampCost: 1,
      })
      .returning();
    if (!reward) throw new Error('Falta la recompensa de prueba');
    await createMerchantMember(db, merchant.id, { userId: user.id });
    const { visit, review } = await createReview(user.id, merchant.id, staff.id, context.clock);
    const stamp = await createStamp(db, visit, context.clock);
    const previousVisit = await createVisit(db, {
      customerId: user.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2025-12-31',
      clock: context.clock,
    });
    const spentStamp = await createStamp(db, previousVisit, context.clock);
    const [delivered] = await db
      .insert(redemptions)
      .values({
        customerId: user.id,
        merchantId: merchant.id,
        rewardId: reward.id,
        stampCost: 1,
        code: '031451',
        status: 'delivered',
        deliveredBy: staff.id,
        deliveredAt: context.now(),
      })
      .returning();
    if (!delivered) throw new Error('Falta el historial de canjes de prueba');
    await db.update(stamps).set({ redemptionId: delivered.id }).where(eq(stamps.id, spentStamp.id));
    await db.insert(redemptions).values({
      customerId: user.id,
      merchantId: merchant.id,
      rewardId: reward.id,
      stampCost: 1,
      code: '031452',
      createdAt: context.now(),
      expiresAt: new Date(context.now().getTime() + 15 * 60_000),
    });
    await db.insert(favorites).values({ customerId: user.id, merchantId: merchant.id });
    await db
      .insert(assistantQueries)
      .values({ customerId: user.id, question: 'Consulta de prueba' });
    await db.insert(assistantMemorySettings).values({
      customerId: user.id,
      enabled: true,
      consentedAt: context.now(),
    });
    await db.insert(assistantMemories).values({
      customerId: user.id,
      key: 'diet',
      value: 'vegan',
      source: 'explicit',
      status: 'active',
      lastSeenDay: '2026-01-02',
      createdAt: context.now(),
      lastUsedAt: context.now(),
      expiresAt: new Date(context.now().getTime() + 86_400_000),
    });
    // RN-43 (#328): un dato libre con su embedding también se borra con la baja.
    await db.insert(assistantMemories).values({
      customerId: user.id,
      kind: 'fact',
      key: null,
      value: 'Evita los lugares ruidosos',
      embedding: Array.from({ length: 384 }, (_, index) => (index === 0 ? 1 : 0)),
      importance: 2,
      source: 'explicit',
      status: 'active',
      lastSeenDay: '2026-01-02',
      createdAt: context.now(),
      lastUsedAt: context.now(),
      expiresAt: new Date(context.now().getTime() + 86_400_000),
    });
    await db.insert(idempotencyKeys).values({
      userId: user.id,
      key: 'test-key',
      route: '/visits',
      requestHash: 'test',
      httpStatus: 201,
      response: {},
    });
    const token = 'a'.repeat(43);
    const familyId = randomUUID();
    const expiresAt = new Date(context.now().getTime() + 60_000);
    const createdAt = context.now();
    await db.insert(sessions).values({
      userId: user.id,
      familyId,
      refreshTokenHash: hashOpaqueAuthToken(token),
      createdAt,
      expiresAt,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0',
    });
    await db.insert(verificationTokens).values({
      userId: user.id,
      type: 'email_verification',
      tokenHash: 'hash-de-prueba',
      createdAt,
      expiresAt,
    });
    const jwt = await context.tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
      familyId,
    });
    const legacyJwt = await context.tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
    });
    let committedBeforeRemoval = false;
    context.storage.remove.mockImplementationOnce(async () => {
      committedBeforeRemoval = (await readUser(user.id))?.photoUrl === null;
    });

    const results = await Promise.all([context.deactivate(jwt), context.deactivate(jwt)]);
    expect(results.map((result) => result.status).sort()).toEqual([204, 401]);
    expect(await readUser(user.id)).toMatchObject({
      email: `deleted-${user.id}@invalid`,
      name: 'Usuario dado de baja',
      passwordHash: '!',
      photoUrl: null,
      preferences: {},
      deactivatedAt: context.now(),
    });
    await context.deactivate(jwt).expect(401);
    await context.deactivate(legacyJwt).expect(401);
    await expect(context.tokens.verify(jwt)).resolves.toMatchObject({ userId: user.id });
    await context.http
      .post('/api/v1/auth/refresh')
      .set('Origin', webOrigin)
      .set('Cookie', `__Secure-refresh=${token}`)
      .expect(401);
    expect(await db.select().from(sessions)).toMatchObject([
      { revokedAt: context.now(), userAgent: null },
    ]);
    expect(await db.select().from(verificationTokens)).toHaveLength(0);
    expect(await db.select().from(favorites)).toHaveLength(0);
    expect(await db.select().from(assistantQueries)).toHaveLength(0);
    // RN-43: la baja borra las preferencias, los datos libres y el consentimiento.
    expect(await db.select().from(assistantMemories)).toHaveLength(0);
    expect(await db.select().from(assistantMemorySettings)).toHaveLength(0);
    expect(await db.select().from(idempotencyKeys)).toHaveLength(0);
    expect(await db.select().from(merchantMembers)).toHaveLength(0);
    expect(await db.select().from(redemptions).where(eq(redemptions.code, '031452'))).toMatchObject(
      [{ status: 'cancelled', cancelledAt: context.now() }],
    );
    expect(await db.select().from(redemptions).where(eq(redemptions.id, delivered.id))).toEqual([
      delivered,
    ]);
    expect(await db.select().from(stamps).where(eq(stamps.id, stamp.id))).toMatchObject([
      { id: stamp.id, expiresAt: context.now() },
    ]);
    expect(await db.select().from(stamps).where(eq(stamps.id, spentStamp.id))).toEqual([
      { ...spentStamp, redemptionId: delivered.id },
    ]);
    expect(await db.select().from(visits).where(eq(visits.id, visit.id))).toHaveLength(1);
    expect(await db.select().from(reviews)).toMatchObject([{ id: review.id, deletedAt: null }]);
    expect(await db.select().from(reviewPhotos)).toHaveLength(1);

    expect(committedBeforeRemoval).toBe(true);
    expect(context.storage.remove).toHaveBeenCalledExactlyOnceWith([avatarPath]);
  });

  it('borra físicamente solo las fotos de las reseñas del cliente que eligió borrarlas', async () => {
    const context = setup();
    const merchant = await createMerchant(db);
    const staff = await createUser(db);
    const user = await createUser(db, { passwordHash });
    const { path, review } = await createReview(user.id, merchant.id, staff.id, context.clock);
    const otherUser = await createUser(db);
    const other = await createReview(otherUser.id, merchant.id, staff.id, context.clock);
    const jwt = await context.tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
    });
    await context.deactivate(jwt, { currentPassword, reviews: 'delete' }).expect(204);
    expect(await db.select().from(reviews).where(eq(reviews.id, review.id))).toMatchObject([
      { id: review.id, deletedAt: context.now() },
    ]);
    expect(await db.select().from(reviews).where(eq(reviews.id, other.review.id))).toEqual([
      other.review,
    ]);
    expect(await db.select().from(reviewPhotos)).toMatchObject([{ reviewId: other.review.id }]);
    expect(context.storage.remove).toHaveBeenCalledExactlyOnceWith([path]);
    expect(context.logger.warn).not.toHaveBeenCalled();
  });

  it('conserva la baja confirmada y deja la ruta recuperable en los logs cuando falla Storage', async () => {
    const context = setup();
    const merchant = await createMerchant(db);
    const staff = await createUser(db);
    const user = await createUser(db, { passwordHash });
    const { path, review } = await createReview(user.id, merchant.id, staff.id, context.clock);
    const jwt = await context.tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
    });
    context.storage.remove.mockRejectedValueOnce(new Error('Storage no disponible'));
    await context.deactivate(jwt, { currentPassword, reviews: 'delete' }).expect(204);
    expect(context.storage.remove).toHaveBeenCalledExactlyOnceWith([path]);
    expect(await readUser(user.id)).toMatchObject({ deactivatedAt: context.now() });
    expect(await db.select().from(reviews)).toMatchObject([
      { id: review.id, deletedAt: context.now() },
    ]);
    expect(context.logger.warn).toHaveBeenCalledExactlyOnceWith(
      {
        event: 'account.deactivation_photo_cleanup_failed',
        folder: 'reviews',
        ownerId: review.id,
        path,
        errorName: 'Error',
      },
      'Quedó pendiente borrar una foto de una cuenta dada de baja',
    );
    await context.deactivate(jwt).expect(401);
  });

  it('revierte la baja y las reseñas si falla la transacción y mantiene intacto Storage', async () => {
    const context = setup((run) =>
      db.transaction((tx) => {
        const deactivation = createDeactivationTransaction(tx);
        return run({
          deactivation: {
            ...deactivation,
            async deleteReviews(userId, now) {
              await deactivation.deleteReviews(userId, now);
              throw new Error('Fallo de prueba después de modificar las reseñas');
            },
          },
          redemptions: createRedemptionCancellationService(
            createRedemptionCancellationRepository(tx),
          ),
        });
      }),
    );
    const user = await createUser(db, { passwordHash });
    const staff = await createUser(db);
    const merchant = await createMerchant(db);
    await createReview(user.id, merchant.id, staff.id, context.clock);
    const jwt = await context.tokens.sign({
      userId: user.id,
      role: 'customer',
      emailVerified: false,
    });
    await context.deactivate(jwt, { currentPassword, reviews: 'delete' }).expect(500);
    expect(await readUser(user.id)).toEqual(user);
    expect(await db.select().from(reviews)).toMatchObject([{ deletedAt: null }]);
    expect(await db.select().from(reviewPhotos)).toHaveLength(1);
    expect(context.storage.remove).not.toHaveBeenCalled();
  });
});
