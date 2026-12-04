import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { errorHandler } from './problem.ts';
import { requireMembership, requireRole, requireVerified } from './authorization.ts';
import type { AuthenticatedUser } from './auth.types.ts';

const USER_ID = '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd';
const MERCHANT_ID = '631fba7e-e378-4df4-afab-915e5d55db79';

function createAuthorizationApp(user: AuthenticatedUser) {
  const app = express();
  app.use((req, _res, next) => {
    req.user = user;
    next();
  });
  app.get('/verified', requireVerified(), (_req, res) => res.sendStatus(204));
  app.get('/role/customer', requireRole('customer'), (_req, res) => res.sendStatus(204));
  app.get('/role/admin', requireRole('admin'), (_req, res) => res.sendStatus(204));
  app.use(errorHandler);
  return app;
}

describe('requireVerified', () => {
  it('rn22 rejects an unverified user and allows a verified user', async () => {
    const unverified = createAuthorizationApp({
      id: USER_ID,
      role: 'customer',
      emailVerified: false,
    });
    const verified = createAuthorizationApp({ id: USER_ID, role: 'customer', emailVerified: true });

    await request(unverified).get('/verified').expect(403);
    await request(verified).get('/verified').expect(204);
  });
});

describe('requireRole', () => {
  it('permits the declared global role and denies a different role', async () => {
    const customerApp = createAuthorizationApp({
      id: USER_ID,
      role: 'customer',
      emailVerified: true,
    });
    const adminApp = createAuthorizationApp({ id: USER_ID, role: 'admin', emailVerified: true });

    await request(customerApp).get('/role/customer').expect(204);
    await request(adminApp).get('/role/customer').expect(403);
    await request(adminApp).get('/role/admin').expect(204);
  });
});

describe('requireMembership', () => {
  const customer = { id: USER_ID, role: 'customer' as const, emailVerified: true };

  function createMerchantApp(findMembership: Parameters<typeof requireMembership>[1]) {
    const app = express();
    app.use((req, _res, next) => {
      req.user = customer;
      next();
    });
    app.get(
      '/merchants/:merchantId',
      requireMembership(['owner', 'staff'], findMembership),
      (req, res) => res.json(req.membership),
    );
    app.use(errorHandler);
    return app;
  }

  it('checks the current membership on every request', async () => {
    const findMembership = vi
      .fn()
      .mockResolvedValueOnce({ role: 'staff' as const, merchantActive: true })
      .mockResolvedValueOnce(null);
    const app = createMerchantApp(findMembership);

    await request(app)
      .get(`/merchants/${MERCHANT_ID}`)
      .expect(200, { merchantId: MERCHANT_ID, role: 'staff' });
    await request(app).get(`/merchants/${MERCHANT_ID}`).expect(404);
    expect(findMembership).toHaveBeenCalledTimes(2);
  });

  it('returns 403 for an insufficient membership role', async () => {
    // This route permits owners only.
    const ownerOnlyApp = express();
    ownerOnlyApp.use((req, _res, next) => {
      req.user = customer;
      next();
    });
    ownerOnlyApp.get(
      '/merchants/:merchantId',
      requireMembership(['owner'], () =>
        Promise.resolve({
          role: 'staff',
          merchantActive: true,
        }),
      ),
      (_req, res) => res.sendStatus(204),
    );
    ownerOnlyApp.use(errorHandler);

    await request(ownerOnlyApp).get(`/merchants/${MERCHANT_ID}`).expect(403);
  });

  it('returns 404 for an inactive merchant or missing membership', async () => {
    const inactive = createMerchantApp(() =>
      Promise.resolve({ role: 'owner', merchantActive: false }),
    );
    const missing = createMerchantApp(() => Promise.resolve(null));

    await request(inactive).get(`/merchants/${MERCHANT_ID}`).expect(404);
    await request(missing).get(`/merchants/${MERCHANT_ID}`).expect(404);
  });

  it('rn27 denies administrators even if a membership row is returned', async () => {
    const findMembership = vi.fn(() =>
      Promise.resolve({ role: 'owner' as const, merchantActive: true }),
    );
    const app = express();
    app.use((req, _res, next) => {
      req.user = { id: USER_ID, role: 'admin', emailVerified: true };
      next();
    });
    app.get('/merchants/:merchantId', requireMembership(['owner'], findMembership), (_req, res) =>
      res.sendStatus(204),
    );
    app.use(errorHandler);

    await request(app).get(`/merchants/${MERCHANT_ID}`).expect(404);
    expect(findMembership).not.toHaveBeenCalled();
  });

  it('rejects a malformed merchant id before looking up membership', async () => {
    const findMembership = vi.fn(() => Promise.resolve(null));
    const app = createMerchantApp(findMembership);

    await request(app).get('/merchants/not-a-uuid').expect(400);
    expect(findMembership).not.toHaveBeenCalled();
  });

  it('returns 503 when the membership lookup fails', async () => {
    const app = createMerchantApp(() => Promise.reject(new Error('database credentials')));

    await request(app).get(`/merchants/${MERCHANT_ID}`).expect(503);
  });
});
