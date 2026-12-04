import express from 'express';
import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, afterEach, beforeEach, describe, inject, it } from 'vitest';
import { createDb } from '../../src/db/client.ts';
import { createAccessTokenService } from '../../src/lib/access-token.ts';
import { merchantMembers, merchants, users } from '../../src/db/schema/index.ts';
import { requireAuth } from '../../src/middlewares/authentication.ts';
import { requireMembership, requireRole } from '../../src/middlewares/authorization.ts';
import { errorHandler } from '../../src/middlewares/problem.ts';
import { createMerchant, createMerchantMember, createUser } from '../support/fixtures.ts';
import { createTestSession } from '../support/test-session.ts';

const db = createDb(inject('databaseUrl'));
const resetSql = sql.raw(
  'TRUNCATE TABLE "merchant_members", "merchants", "merchant_types", "verification_tokens", "sessions", "users" RESTART IDENTITY CASCADE',
);

beforeEach(async () => db.execute(resetSql));
afterEach(async () => db.execute(resetSql));
afterAll(async () => db.$client.end());

function createProtectedMerchantApp() {
  const tokenService = createAccessTokenService({
    secret: 'only-for-tests-never-load-production-secrets-0123456789',
  });

  const requireCurrentUser = requireAuth({
    verifyAccessToken: (token) => tokenService.verify(token),
    findActivePrincipal: async (userId) => {
      const [user] = await db
        .select({
          id: users.id,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
          deactivatedAt: users.deactivatedAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1);
      if (!user || user.deactivatedAt) return null;
      return {
        id: user.id,
        role: user.role,
        emailVerified: user.emailVerifiedAt !== null,
      };
    },
  });

  const findMembership = async (userId: string, merchantId: string) => {
    const [membership] = await db
      .select({ role: merchantMembers.role, merchantActive: merchants.active })
      .from(merchantMembers)
      .innerJoin(merchants, eq(merchantMembers.merchantId, merchants.id))
      .where(and(eq(merchantMembers.userId, userId), eq(merchantMembers.merchantId, merchantId)))
      .limit(1);
    return membership ?? null;
  };

  const app = express();
  app.get(
    '/merchants/:merchantId/private',
    requireCurrentUser,
    requireMembership(['owner', 'staff'], findMembership),
    (req, res) => res.json(req.membership),
  );
  app.get('/customer-only', requireCurrentUser, requireRole('customer'), (_req, res) =>
    res.sendStatus(204),
  );
  app.get('/admin-only', requireCurrentUser, requireRole('admin'), (_req, res) =>
    res.sendStatus(204),
  );
  app.use(errorHandler);
  return app;
}

describe('autorización con PostgreSQL', () => {
  it('lee la membresía real en cada pedido y deja de autorizar al quitarla', async () => {
    const customer = await createUser(db, { emailVerifiedAt: new Date() });
    const merchant = await createMerchant(db);
    await createMerchantMember(db, merchant.id, { userId: customer.id, role: 'staff' });
    const token = await createTestSession({
      userId: customer.id,
      role: 'customer',
      emailVerified: true,
      now: new Date(),
    });
    const app = createProtectedMerchantApp();

    await request(app)
      .get(`/merchants/${merchant.id}/private`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200, { merchantId: merchant.id, role: 'staff' });

    await db
      .delete(merchantMembers)
      .where(
        and(eq(merchantMembers.userId, customer.id), eq(merchantMembers.merchantId, merchant.id)),
      );

    await request(app)
      .get(`/merchants/${merchant.id}/private`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
  });

  it('rn27 denies a global admin even when an inconsistent membership row exists', async () => {
    const admin = await createUser(db, {
      email: 'admin-permissions@example.test',
      role: 'admin',
      emailVerifiedAt: new Date(),
    });
    const merchant = await createMerchant(db);
    await createMerchantMember(db, merchant.id, { userId: admin.id, role: 'owner' });
    const token = await createTestSession({
      userId: admin.id,
      role: 'admin',
      emailVerified: true,
      now: new Date(),
    });
    const app = createProtectedMerchantApp();

    await request(app)
      .get(`/merchants/${merchant.id}/private`)
      .set('Authorization', `Bearer ${token}`)
      .expect(404);
    await request(app).get('/customer-only').set('Authorization', `Bearer ${token}`).expect(403);
    await request(app).get('/admin-only').set('Authorization', `Bearer ${token}`).expect(204);
  });
});
