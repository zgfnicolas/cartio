import { redemptionResponseSchema } from '@cartio/shared';
import { eq, sql } from 'drizzle-orm';
import { Router } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from 'vitest';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import {
  merchantMembers,
  merchantTypes,
  redemptions,
  reviews,
  rewards,
  stamps,
  type users,
} from '../../src/db/schema/index.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { createMailer } from '../../src/lib/mail/mailer.ts';
import { hashPassword, verifyPassword } from '../../src/lib/password-hasher.ts';
import { createImageStorage } from '../../src/lib/storage/storage.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import {
  createAdminMerchantRepository,
  createAdminMerchantTransaction,
} from '../../src/modules/admin/admin-merchants.repository.ts';
import { createAdminMerchantRouter } from '../../src/modules/admin/admin-merchants.routes.ts';
import { createAdminMerchantService } from '../../src/modules/admin/admin-merchants.service.ts';
import {
  createDeactivationRepository,
  createDeactivationTransaction,
} from '../../src/modules/auth/auth-deactivation.repository.ts';
import { createDeactivationRouter } from '../../src/modules/auth/auth-deactivation.routes.ts';
import { createDeactivationService } from '../../src/modules/auth/auth-deactivation.service.ts';
import { createAccountRateLimits } from '../../src/modules/auth/auth-rate-limits.ts';
import {
  createAuthRepository,
  createOwnerAccountTransaction,
} from '../../src/modules/auth/auth.repository.ts';
import { createOwnerAccountService } from '../../src/modules/auth/auth.service.ts';
import { createMerchantStaffTransaction } from '../../src/modules/merchants/merchants-staff.repository.ts';
import { createMerchantStaffRouter } from '../../src/modules/merchants/merchants-staff.routes.ts';
import { createMerchantStaffService } from '../../src/modules/merchants/merchants-staff.service.ts';
import { createMerchantRepository } from '../../src/modules/merchants/merchants.repository.ts';
import { createRedemptionCancellationRepository } from '../../src/modules/redemptions/redemptions-cancellation.repository.ts';
import { createRedemptionCancellationService } from '../../src/modules/redemptions/redemptions-cancellation.service.ts';
import { createCashierRedemptionRepository } from '../../src/modules/redemptions/redemptions-cashier.repository.ts';
import { createCashierRedemptionsRouter } from '../../src/modules/redemptions/redemptions-cashier.routes.ts';
import { createCashierRedemptionService } from '../../src/modules/redemptions/redemptions-cashier.service.ts';
import { createRedemptionRepository } from '../../src/modules/redemptions/redemptions.repository.ts';
import { createCustomerRedemptionsRouter } from '../../src/modules/redemptions/redemptions.routes.ts';
import { createRedemptionService } from '../../src/modules/redemptions/redemptions.service.ts';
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
const currentPassword = 'contraseña segura de prueba';
const baseNow = new Date('2026-01-10T15:00:00.000Z');
const verifiedAt = new Date('2026-01-01T00:00:00.000Z');
const stampClock = new TestClock(new Date('2026-01-01T15:00:00.000Z'));

let passwordHash: string;
let currentNow = new Date(baseNow);

const tokens = createAccessTokenService({ secret: TEST_JWT_SECRET, now: () => currentNow });
const auth = createAuthRepository(db, () => currentNow);
const authenticate = requireAuth({
  verifyAccessToken: (token) => tokens.verify(token),
  findActivePrincipal: (id, claims) => auth.findActivePrincipal(id, claims),
});

const merchantRepository = createMerchantRepository(db);
const findMembership = (userId: string, merchantId: string) =>
  merchantRepository.findMembership(userId, merchantId);

let rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
const logger = { info: vi.fn(), warn: vi.fn() };
const storage = {
  publicUrl: (path: string) => `https://storage.example.test/${path}`,
  remove: vi.fn<(paths: readonly string[]) => Promise<void>>().mockResolvedValue(undefined),
};
const mailer = createMailer({
  logger,
  now: () => currentNow,
  transport: { name: 'smtp', send: () => Promise.resolve() },
});

let skipArgonForRace = false;

const deactivationRepository = createDeactivationRepository(db);
const profileRouter = Router();
profileRouter.use(
  createDeactivationRouter(
    createDeactivationService({
      findCredentials: (userId) => deactivationRepository.findCredentials(userId),
      transaction: (operation) =>
        db.transaction((tx) =>
          operation({
            deactivation: createDeactivationTransaction(tx),
            redemptions: createRedemptionCancellationService(
              createRedemptionCancellationRepository(tx),
            ),
          }),
        ),
      storage,
      logger,
      now: () => currentNow,
      verifyPassword: (hash, plain) =>
        skipArgonForRace
          ? Promise.resolve(plain === currentPassword && hash === passwordHash)
          : verifyPassword(hash, plain),
    }),
    authenticate,
  ),
);
profileRouter.use(
  createCustomerRedemptionsRouter(
    createRedemptionService({
      repository: createRedemptionRepository(db),
      consumeRedemptionRequest: (customerId) => rateLimits.consumeRedemptionRequest(customerId),
      logger,
      now: () => currentNow,
    }),
    authenticate,
  ),
);

const merchantsRouter = Router();
merchantsRouter.use(
  createMerchantStaffRouter(
    createMerchantStaffService({
      transaction: (operation) =>
        db.transaction((tx) =>
          operation({
            staff: createMerchantStaffTransaction(tx),
            redemptions: createRedemptionCancellationService(
              createRedemptionCancellationRepository(tx),
            ),
          }),
        ),
      consumeLookupQuota: (ownerId) => rateLimits.consumeStaffLookup(ownerId),
      remainingLookups: (ownerId) => rateLimits.remainingStaffLookups(ownerId),
      logger,
      now: () => currentNow,
    }),
    authenticate,
    findMembership,
  ),
);
merchantsRouter.use(
  createCashierRedemptionsRouter(
    createCashierRedemptionService({
      repository: createCashierRedemptionRepository(db),
      logger,
      now: () => currentNow,
    }),
    authenticate,
    findMembership,
  ),
);

const adminRouter = createAdminMerchantRouter({
  service: createAdminMerchantService(
    (operation) =>
      db.transaction((tx) =>
        operation({
          merchants: createAdminMerchantTransaction(tx),
          owners: createOwnerAccountService(createOwnerAccountTransaction(tx), () => currentNow),
          redemptions: createRedemptionCancellationService(
            createRedemptionCancellationRepository(tx),
          ),
        }),
      ),
    {
      repository: createAdminMerchantRepository(db),
      storage: createImageStorage(null),
      logger,
      now: () => currentNow,
    },
  ),
  mailer,
  webOrigin: 'https://cartio.example.test',
  authenticate,
});

const http = request(
  createApp({
    env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
    checkDatabase: () => Promise.resolve(),
    profile: profileRouter,
    merchants: merchantsRouter,
    admin: adminRouter,
  }),
);

const problem = /application\/problem\+json/;
const tokenFor = (user: typeof users.$inferSelect) =>
  tokens.sign({ userId: user.id, emailVerified: user.emailVerifiedAt !== null, role: user.role });
const createVerifiedUser = (overrides: Partial<typeof users.$inferInsert> = {}) =>
  createUser(db, { emailVerifiedAt: verifiedAt, passwordHash, ...overrides });
const createCafeMerchant = (overrides: Parameters<typeof createMerchant>[1] = {}) =>
  createMerchant(db, { typeSlug: 'cafe', ...overrides });

async function createRewardFixture(merchantId: string, stampCost = 1) {
  const menuItem = await createMenuItem(db, merchantId);
  const [reward] = await db
    .insert(rewards)
    .values({ merchantId, menuItemId: menuItem.id, name: 'Café con leche', stampCost })
    .returning();
  if (!reward) throw new Error('No se pudo crear la recompensa de prueba');
  return reward;
}

async function grantStamp(customerId: string, merchantId: string, staffId: string, day: number) {
  const visit = await createVisit(db, {
    customerId,
    merchantId,
    staffId,
    businessDate: `2026-01-${String(day).padStart(2, '0')}`,
    clock: stampClock,
  });
  const stamp = await createStamp(db, visit, stampClock);
  await db
    .update(stamps)
    .set({ expiresAt: new Date('2026-06-01T15:00:00.000Z') })
    .where(eq(stamps.id, stamp.id));
  return { visit, stamp };
}

beforeAll(async () => {
  passwordHash = await hashPassword(currentPassword);
});

beforeEach(async () => {
  currentNow = new Date(baseNow);
  skipArgonForRace = false;
  rateLimits = createAccountRateLimits({ now: () => currentNow.getTime() });
  logger.info.mockClear();
  logger.warn.mockClear();
  storage.remove.mockClear();
  await db.execute(sql`TRUNCATE TABLE users, merchant_types RESTART IDENTITY CASCADE`);
  await db.insert(merchantTypes).values({ slug: 'cafe', name: 'Cafetería' });
});

afterAll(async () => db.$client.end());

describe('cancelaciones automáticas de canjes por otras reglas (#59)', () => {
  it('rn08 al agregar como empleado cancela solo sus pendientes en ese comercio, expira vencidos y conserva sellos, reseñas, ajenos y otros comercios', async () => {
    const owner = await createVerifiedUser({ name: 'Dueño A' });
    const otherOwner = await createVerifiedUser({ name: 'Dueño B' });
    const customer = await createVerifiedUser({
      name: 'Sofía Cliente',
      email: 'sofia@example.test',
    });
    const bystander = await createVerifiedUser({
      name: 'Otro Cliente',
      email: 'ajeno-staff@example.test',
    });
    const merchantA = await createCafeMerchant({ name: 'Comercio A' });
    const merchantB = await createCafeMerchant({ name: 'Comercio B' });
    await createMerchantMember(db, merchantA.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchantB.id, { userId: otherOwner.id, role: 'owner' });
    const rewardA = await createRewardFixture(merchantA.id, 1);
    const rewardB = await createRewardFixture(merchantB.id, 1);

    const { visit: visitA, stamp: stampA } = await grantStamp(
      customer.id,
      merchantA.id,
      owner.id,
      1,
    );
    await grantStamp(customer.id, merchantB.id, otherOwner.id, 2);
    await grantStamp(bystander.id, merchantA.id, owner.id, 3);

    // Reseña publicada en comercio A (RN-08: debe seguir publicada).
    const [review] = await db
      .insert(reviews)
      .values({
        customerId: customer.id,
        merchantId: merchantA.id,
        visitId: visitA.id,
        overall: 5,
        body: 'Excelente atención y café recién hecho, muy recomendable para volver con amigos pronto.',
      })
      .returning();

    // Canje ya entregado en comercio A (debe seguir delivered).
    const [deliveredA] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: merchantA.id,
        rewardId: rewardA.id,
        stampCost: 1,
        code: '100001',
        status: 'delivered',
        createdAt: new Date('2026-01-05T15:00:00.000Z'),
        expiresAt: new Date('2026-01-05T15:15:00.000Z'),
        deliveredBy: owner.id,
        deliveredAt: new Date('2026-01-05T15:05:00.000Z'),
      })
      .returning();

    // Cliente pide un canje pendiente vigente en comercio A y otro en comercio B; otro cliente pide en A.
    const customerBearer = `Bearer ${await tokenFor(customer)}`;
    const pendingA = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', customerBearer)
          .send({ rewardId: rewardA.id })
      ).body,
    );
    const pendingB = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', customerBearer)
          .send({ rewardId: rewardB.id })
      ).body,
    );
    const bystanderPendingA = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(bystander)}`)
          .send({ rewardId: rewardA.id })
      ).body,
    );

    logger.info.mockClear();
    currentNow = new Date('2026-01-10T15:05:00.000Z');
    const added = await http
      .post(`/api/v1/merchants/${merchantA.id}/staff`)
      .set('Authorization', `Bearer ${await tokenFor(owner)}`)
      .send({ email: customer.email });
    expect(added.status).toBe(201);

    // El pendiente de comercio A quedó cancelado; el de otro cliente en A, el entregado de A y el pendiente de B siguen intactos.
    const [rowA] = await db.select().from(redemptions).where(eq(redemptions.id, pendingA.id));
    const [rowB] = await db.select().from(redemptions).where(eq(redemptions.id, pendingB.id));
    const [rowBystander] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, bystanderPendingA.id));
    const [rowDelivered] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, deliveredA!.id));
    expect(rowA).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowB?.status).toBe('pending');
    expect(rowBystander?.status).toBe('pending');
    expect(rowDelivered?.status).toBe('delivered');

    // Conserva su sello en comercio A y su reseña publicada (RN-08).
    const [storedStamp] = await db.select().from(stamps).where(eq(stamps.id, stampA.id));
    expect(storedStamp?.redemptionId).toBeNull();
    expect(storedStamp?.expiresAt).toEqual(new Date('2026-06-01T15:00:00.000Z'));
    const [storedReview] = await db.select().from(reviews).where(eq(reviews.id, review!.id));
    expect(storedReview?.status).toBe('published');
    expect(storedReview?.deletedAt).toBeNull();

    // Auditoría `redemption.cancelled` sin exponer el código de 6 dígitos.
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingA.id,
        merchantId: merchantA.id,
        customerId: customer.id,
        reason: 'member_added',
      },
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingA.code);

    // Si había un pendiente ya vencido sin marcar (RN-07), al agregar otro empleado se marca `expired` y no `cancelled`.
    const secondCustomer = await createVerifiedUser({ email: 'vencido@example.test' });
    const [overdue] = await db
      .insert(redemptions)
      .values({
        customerId: secondCustomer.id,
        merchantId: merchantA.id,
        rewardId: rewardA.id,
        stampCost: 1,
        code: '100002',
        status: 'pending',
        createdAt: new Date('2026-01-10T14:00:00.000Z'),
        expiresAt: currentNow,
      })
      .returning();
    logger.info.mockClear();
    expect(
      (
        await http
          .post(`/api/v1/merchants/${merchantA.id}/staff`)
          .set('Authorization', `Bearer ${await tokenFor(owner)}`)
          .send({ email: secondCustomer.email })
      ).status,
    ).toBe(201);
    const [overdueRow] = await db.select().from(redemptions).where(eq(redemptions.id, overdue!.id));
    expect(overdueRow).toMatchObject({ status: 'expired', cancelledAt: null });
    expect(logger.info).not.toHaveBeenCalledWith(
      expect.objectContaining({ event: 'redemption.cancelled' }),
      expect.any(String),
    );
  });

  it('rn08 al transferir un comercio cancela solo los canjes pendientes del nuevo dueño en ese comercio y conserva sellos y ajenos', async () => {
    const admin = await createVerifiedUser({ role: 'admin', name: 'Admin' });
    const oldOwner = await createVerifiedUser({ name: 'Dueño Viejo' });
    const otherOwner = await createVerifiedUser({ name: 'Dueño B' });
    const newOwner = await createVerifiedUser({
      name: 'Nuevo Dueño',
      email: 'nuevo-dueno@example.test',
    });
    const bystander = await createVerifiedUser({
      name: 'Cliente Ajeno',
      email: 'ajeno-transfer@example.test',
    });
    const merchantA = await createCafeMerchant({ name: 'Local Transferido' });
    const merchantB = await createCafeMerchant({ name: 'Otro Local' });
    await createMerchantMember(db, merchantA.id, { userId: oldOwner.id, role: 'owner' });
    await createMerchantMember(db, merchantB.id, { userId: otherOwner.id, role: 'owner' });
    const rewardA = await createRewardFixture(merchantA.id, 1);
    const rewardB = await createRewardFixture(merchantB.id, 1);
    const { stamp: newOwnerStampA } = await grantStamp(newOwner.id, merchantA.id, oldOwner.id, 1);
    await grantStamp(newOwner.id, merchantB.id, otherOwner.id, 2);
    await grantStamp(bystander.id, merchantA.id, oldOwner.id, 3);

    const newOwnerBearer = `Bearer ${await tokenFor(newOwner)}`;
    const pendingA = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', newOwnerBearer)
          .send({ rewardId: rewardA.id })
      ).body,
    );
    const pendingB = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', newOwnerBearer)
          .send({ rewardId: rewardB.id })
      ).body,
    );
    const bystanderPendingA = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(bystander)}`)
          .send({ rewardId: rewardA.id })
      ).body,
    );

    logger.info.mockClear();
    currentNow = new Date('2026-01-10T15:06:00.000Z');
    const transferRes = await http
      .post(`/api/v1/admin/merchants/${merchantA.id}/transfer`)
      .set('Authorization', `Bearer ${await tokenFor(admin)}`)
      .send({ ownerEmail: newOwner.email });
    expect(transferRes.status).toBe(200);

    const [rowA] = await db.select().from(redemptions).where(eq(redemptions.id, pendingA.id));
    const [rowB] = await db.select().from(redemptions).where(eq(redemptions.id, pendingB.id));
    const [rowBystander] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, bystanderPendingA.id));
    const [storedStamp] = await db.select().from(stamps).where(eq(stamps.id, newOwnerStampA.id));
    expect(rowA).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowB?.status).toBe('pending');
    expect(rowBystander?.status).toBe('pending');
    expect(storedStamp).toMatchObject({
      redemptionId: null,
      expiresAt: new Date('2026-06-01T15:00:00.000Z'),
    });
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingA.id,
        merchantId: merchantA.id,
        customerId: newOwner.id,
        reason: 'member_added',
      },
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingA.code);
  });

  it('rn23 en la baja del cliente cancela sus pendientes en todos los comercios, expira vencidos y no toca ajenos ni entregados', async () => {
    const owner = await createVerifiedUser();
    const customer = await createVerifiedUser({ name: 'Baja Cliente' });
    const otherCustomer = await createVerifiedUser({ name: 'Otro Cliente' });
    const merchantA = await createCafeMerchant({ name: 'Local 1' });
    const merchantB = await createCafeMerchant({ name: 'Local 2' });
    const merchantC = await createCafeMerchant({ name: 'Local 3' });
    await createMerchantMember(db, merchantA.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchantB.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchantC.id, { userId: owner.id, role: 'owner' });
    const rewardA = await createRewardFixture(merchantA.id, 1);
    const rewardB = await createRewardFixture(merchantB.id, 1);
    const rewardC = await createRewardFixture(merchantC.id, 1);

    await grantStamp(customer.id, merchantA.id, owner.id, 1);
    await grantStamp(customer.id, merchantB.id, owner.id, 2);
    await grantStamp(otherCustomer.id, merchantA.id, owner.id, 3);

    const customerBearer = `Bearer ${await tokenFor(customer)}`;
    const pendingA = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', customerBearer)
          .send({ rewardId: rewardA.id })
      ).body,
    );
    const pendingB = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', customerBearer)
          .send({ rewardId: rewardB.id })
      ).body,
    );
    const otherPending = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(otherCustomer)}`)
          .send({ rewardId: rewardA.id })
      ).body,
    );

    // En merchantC sembramos un pendiente ya vencido sin marcar (RN-07) y en merchantB un entregado previo.
    const [overdueC] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: merchantC.id,
        rewardId: rewardC.id,
        stampCost: 1,
        code: '200001',
        status: 'pending',
        createdAt: new Date('2026-01-10T14:00:00.000Z'),
        expiresAt: new Date('2026-01-10T14:15:00.000Z'),
      })
      .returning();
    const [deliveredB] = await db
      .insert(redemptions)
      .values({
        customerId: customer.id,
        merchantId: merchantB.id,
        rewardId: rewardB.id,
        stampCost: 1,
        code: '200002',
        status: 'delivered',
        createdAt: new Date('2026-01-05T14:00:00.000Z'),
        expiresAt: new Date('2026-01-05T14:15:00.000Z'),
        deliveredBy: owner.id,
        deliveredAt: new Date('2026-01-05T14:05:00.000Z'),
      })
      .returning();

    logger.info.mockClear();
    currentNow = new Date('2026-01-10T15:05:00.000Z');
    const deactivateRes = await http
      .post('/api/v1/me/deactivate')
      .set('Authorization', `Bearer ${await tokenFor(customer)}`)
      .send({ currentPassword, reviews: 'keep' });
    expect(deactivateRes.status).toBe(204);

    const [rowA] = await db.select().from(redemptions).where(eq(redemptions.id, pendingA.id));
    const [rowB] = await db.select().from(redemptions).where(eq(redemptions.id, pendingB.id));
    const [rowOverdue] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, overdueC!.id));
    const [rowDelivered] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, deliveredB!.id));
    const [rowOther] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, otherPending.id));
    expect(rowA).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowB).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowOverdue).toMatchObject({ status: 'expired', cancelledAt: null });
    expect(rowDelivered?.status).toBe('delivered');
    expect(rowOther?.status).toBe('pending');
    expect(logger.info).toHaveBeenCalledTimes(2);
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingA.id,
        merchantId: merchantA.id,
        customerId: customer.id,
        reason: 'customer_deactivated',
      },
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingB.id,
        merchantId: merchantB.id,
        customerId: customer.id,
        reason: 'customer_deactivated',
      },
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingA.code);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingB.code);
  });

  it('rn24 al desactivar el comercio cancela todos sus pendientes sin tocar sellos, entregados ni otros comercios y reactivar no los restituye', async () => {
    const admin = await createVerifiedUser({ role: 'admin' });
    const owner = await createVerifiedUser();
    const customer1 = await createVerifiedUser();
    const customer2 = await createVerifiedUser();
    const customer3 = await createVerifiedUser();
    const merchantA = await createCafeMerchant({ name: 'Desactivado' });
    const merchantB = await createCafeMerchant({ name: 'Sigue Activo' });
    await createMerchantMember(db, merchantA.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchantB.id, { userId: owner.id, role: 'owner' });
    const rewardA = await createRewardFixture(merchantA.id, 1);
    const rewardB = await createRewardFixture(merchantB.id, 1);

    const { stamp: stamp1 } = await grantStamp(customer1.id, merchantA.id, owner.id, 1);
    await grantStamp(customer1.id, merchantB.id, owner.id, 2);
    await grantStamp(customer2.id, merchantA.id, owner.id, 3);

    const pendingA1 = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customer1)}`)
          .send({ rewardId: rewardA.id })
      ).body,
    );
    const pendingA2 = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customer2)}`)
          .send({ rewardId: rewardA.id })
      ).body,
    );
    const pendingB = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customer1)}`)
          .send({ rewardId: rewardB.id })
      ).body,
    );
    const [deliveredA] = await db
      .insert(redemptions)
      .values({
        customerId: customer1.id,
        merchantId: merchantA.id,
        rewardId: rewardA.id,
        stampCost: 1,
        code: '300000',
        status: 'delivered',
        createdAt: new Date('2026-01-05T14:00:00.000Z'),
        expiresAt: new Date('2026-01-05T14:15:00.000Z'),
        deliveredBy: owner.id,
        deliveredAt: new Date('2026-01-05T14:05:00.000Z'),
      })
      .returning();
    const [overdueA] = await db
      .insert(redemptions)
      .values({
        customerId: customer3.id,
        merchantId: merchantA.id,
        rewardId: rewardA.id,
        stampCost: 1,
        code: '300001',
        status: 'pending',
        createdAt: new Date('2026-01-10T14:00:00.000Z'),
        expiresAt: new Date('2026-01-10T14:15:00.000Z'),
      })
      .returning();

    logger.info.mockClear();
    currentNow = new Date('2026-01-10T15:05:00.000Z');
    const adminBearer = `Bearer ${await tokenFor(admin)}`;
    expect(
      (
        await http
          .post(`/api/v1/admin/merchants/${merchantA.id}/deactivate`)
          .set('Authorization', adminBearer)
      ).status,
    ).toBe(200);

    const [rowA1] = await db.select().from(redemptions).where(eq(redemptions.id, pendingA1.id));
    const [rowA2] = await db.select().from(redemptions).where(eq(redemptions.id, pendingA2.id));
    const [rowDelivered] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, deliveredA!.id));
    const [rowOverdue] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, overdueA!.id));
    const [rowB] = await db.select().from(redemptions).where(eq(redemptions.id, pendingB.id));
    const [storedStamp] = await db.select().from(stamps).where(eq(stamps.id, stamp1.id));
    expect(rowA1).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowA2).toMatchObject({ status: 'cancelled', cancelledAt: currentNow });
    expect(rowDelivered?.status).toBe('delivered');
    expect(rowOverdue).toMatchObject({ status: 'expired', cancelledAt: null });
    expect(rowB?.status).toBe('pending');
    expect(storedStamp?.redemptionId).toBeNull();
    expect(logger.info).toHaveBeenCalledTimes(3);
    expect(logger.info).toHaveBeenCalledWith(
      expect.objectContaining({
        event: 'admin.merchant_deactivated',
        merchantId: merchantA.id,
        cancelledRedemptionsCount: 2,
      }),
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingA1.id,
        merchantId: merchantA.id,
        customerId: customer1.id,
        reason: 'merchant_deactivated',
      },
      expect.any(String),
    );
    expect(logger.info).toHaveBeenCalledWith(
      {
        event: 'redemption.cancelled',
        redemptionId: pendingA2.id,
        merchantId: merchantA.id,
        customerId: customer2.id,
        reason: 'merchant_deactivated',
      },
      expect.any(String),
    );
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingA1.code);
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain(pendingA2.code);

    // Reactivar no restituye los canjes cancelados.
    expect(
      (
        await http
          .post(`/api/v1/admin/merchants/${merchantA.id}/reactivate`)
          .set('Authorization', adminBearer)
      ).status,
    ).toBe(200);
    const [afterReactivate] = await db
      .select()
      .from(redemptions)
      .where(eq(redemptions.id, pendingA1.id));
    expect(afterReactivate?.status).toBe('cancelled');
  });

  it('rn08, rn23 y rn24 resuelven concurrencia real contra entrega en caja sin deadlocks', async () => {
    const admin = await createVerifiedUser({ role: 'admin' });
    const owner = await createVerifiedUser();
    const customerStaffRace = await createVerifiedUser({ email: 'race-staff@example.test' });
    const customerDeactRace = await createVerifiedUser({ email: 'race-baja@example.test' });
    const customerDeactFirst = await createVerifiedUser({ email: 'baja-antes@example.test' });
    const customerMerchantRace = await createVerifiedUser({ email: 'race-local@example.test' });

    const merchant1 = await createCafeMerchant({ name: 'Race 1' });
    const merchant2 = await createCafeMerchant({ name: 'Race 2' });
    await createMerchantMember(db, merchant1.id, { userId: owner.id, role: 'owner' });
    await createMerchantMember(db, merchant2.id, { userId: owner.id, role: 'owner' });
    const reward1 = await createRewardFixture(merchant1.id, 1);
    const reward2 = await createRewardFixture(merchant2.id, 1);

    const { stamp: s1 } = await grantStamp(customerStaffRace.id, merchant1.id, owner.id, 1);
    const { stamp: s2 } = await grantStamp(customerDeactRace.id, merchant1.id, owner.id, 2);
    const { stamp: sDeactFirst } = await grantStamp(
      customerDeactFirst.id,
      merchant1.id,
      owner.id,
      3,
    );
    const { stamp: s3 } = await grantStamp(customerMerchantRace.id, merchant2.id, owner.id, 4);

    const r1 = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customerStaffRace)}`)
          .send({ rewardId: reward1.id })
      ).body,
    );
    const r2 = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customerDeactRace)}`)
          .send({ rewardId: reward1.id })
      ).body,
    );
    const rDeactFirst = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customerDeactFirst)}`)
          .send({ rewardId: reward1.id })
      ).body,
    );
    const r3 = redemptionResponseSchema.parse(
      (
        await http
          .post('/api/v1/me/redemptions')
          .set('Authorization', `Bearer ${await tokenFor(customerMerchantRace)}`)
          .send({ rewardId: reward2.id })
      ).body,
    );

    const ownerBearer = `Bearer ${await tokenFor(owner)}`;
    const adminBearer = `Bearer ${await tokenFor(admin)}`;

    // 1) Alta de empleado (RN-08) vs entrega en caja en paralelo.
    const [addStaffRes, deliverStaffRes] = await Promise.all([
      http
        .post(`/api/v1/merchants/${merchant1.id}/staff`)
        .set('Authorization', ownerBearer)
        .send({ email: customerStaffRace.email }),
      http
        .post(`/api/v1/merchants/${merchant1.id}/redemptions/deliver`)
        .set('Authorization', ownerBearer)
        .send({ code: r1.code }),
    ]);
    expect(addStaffRes.status).toBe(201);
    expect([200, 409]).toContain(deliverStaffRes.status);
    const [finalR1] = await db.select().from(redemptions).where(eq(redemptions.id, r1.id));
    const [finalS1] = await db.select().from(stamps).where(eq(stamps.id, s1.id));
    if (deliverStaffRes.status === 200) {
      expect(finalR1?.status).toBe('delivered');
      expect(finalS1?.redemptionId).toBe(r1.id);
    } else {
      expect(deliverStaffRes.headers['content-type']).toMatch(problem);
      expect(deliverStaffRes.body).toMatchObject({
        status: 409,
        code: 'redemption_already_cancelled',
      });
      expect(finalR1?.status).toBe('cancelled');
      expect(finalS1?.redemptionId).toBeNull();
    }

    // 2) Baja de cuenta (RN-23) vs entrega en caja en paralelo sin retardo de Argon2 para competir directo en PostgreSQL.
    skipArgonForRace = true;
    const [deactivateUserRes, deliverUserRes] = await Promise.all([
      http
        .post('/api/v1/me/deactivate')
        .set('Authorization', `Bearer ${await tokenFor(customerDeactRace)}`)
        .send({ currentPassword, reviews: 'keep' }),
      http
        .post(`/api/v1/merchants/${merchant1.id}/redemptions/deliver`)
        .set('Authorization', ownerBearer)
        .send({ code: r2.code }),
    ]);
    expect(deactivateUserRes.status).toBe(204);
    expect([200, 409]).toContain(deliverUserRes.status);
    const [finalR2] = await db.select().from(redemptions).where(eq(redemptions.id, r2.id));
    const [finalS2] = await db.select().from(stamps).where(eq(stamps.id, s2.id));
    if (deliverUserRes.status === 200) {
      expect(finalR2?.status).toBe('delivered');
      expect(finalS2?.redemptionId).toBe(r2.id);
    } else {
      expect(deliverUserRes.headers['content-type']).toMatch(problem);
      expect(deliverUserRes.body).toMatchObject({
        status: 409,
        code: 'redemption_already_cancelled',
      });
      expect(finalR2?.status).toBe('cancelled');
      expect(finalS2).toMatchObject({ redemptionId: null, expiresAt: currentNow });
    }

    // 2b) Caso determinístico donde la baja (RN-23) se completa antes de entregar en caja: 409 y sello vencido sin borrar.
    expect(
      (
        await http
          .post('/api/v1/me/deactivate')
          .set('Authorization', `Bearer ${await tokenFor(customerDeactFirst)}`)
          .send({ currentPassword, reviews: 'keep' })
      ).status,
    ).toBe(204);
    const deliverAfterDeact = await http
      .post(`/api/v1/merchants/${merchant1.id}/redemptions/deliver`)
      .set('Authorization', ownerBearer)
      .send({ code: rDeactFirst.code });
    expect(deliverAfterDeact.status).toBe(409);
    expect(deliverAfterDeact.headers['content-type']).toMatch(problem);
    expect(deliverAfterDeact.body).toMatchObject({
      status: 409,
      code: 'redemption_already_cancelled',
    });
    const [finalSDeactFirst] = await db.select().from(stamps).where(eq(stamps.id, sDeactFirst.id));
    expect(finalSDeactFirst).toMatchObject({ redemptionId: null, expiresAt: currentNow });

    // 3) Desactivación de comercio (RN-24) vs entrega en caja en paralelo.
    const [deactivateMerchantRes, deliverMerchantRes] = await Promise.all([
      http
        .post(`/api/v1/admin/merchants/${merchant2.id}/deactivate`)
        .set('Authorization', adminBearer),
      http
        .post(`/api/v1/merchants/${merchant2.id}/redemptions/deliver`)
        .set('Authorization', ownerBearer)
        .send({ code: r3.code }),
    ]);
    expect(deactivateMerchantRes.status).toBe(200);
    expect([200, 404]).toContain(deliverMerchantRes.status);
    const [finalR3] = await db.select().from(redemptions).where(eq(redemptions.id, r3.id));
    const [finalS3] = await db.select().from(stamps).where(eq(stamps.id, s3.id));
    if (deliverMerchantRes.status === 200) {
      expect(finalR3?.status).toBe('delivered');
      expect(finalS3?.redemptionId).toBe(r3.id);
    } else {
      expect(deliverMerchantRes.headers['content-type']).toMatch(problem);
      expect(deliverMerchantRes.body).toMatchObject({ status: 404, code: 'not_found' });
      expect(finalR3?.status).toBe('cancelled');
      expect(finalS3?.redemptionId).toBeNull();
    }
    const membersCheck = await db
      .select()
      .from(merchantMembers)
      .where(eq(merchantMembers.userId, customerStaffRace.id));
    expect(membersCheck).toHaveLength(1);
  });
});
