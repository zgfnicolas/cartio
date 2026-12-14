import { afterAll, afterEach, beforeEach, describe, expect, inject, it } from 'vitest';
import request from 'supertest';
import { sql } from 'drizzle-orm';
import { createApp } from '../../src/app.ts';
import { createDb } from '../../src/db/client.ts';
import { pingDatabase } from '../../src/db/ping.ts';
import {
  createMerchant,
  createMerchantMember,
  createUser,
  createVisit,
} from '../support/fixtures.ts';
import { TestClock } from '../support/test-clock.ts';

const db = createDb(inject('databaseUrl'));
const truncateSql = sql.raw(
  `TRUNCATE TABLE ${[
    'review_flags',
    'review_replies',
    'review_photos',
    'review_menu_items',
    'reviews',
    'favorites',
    'assistant_queries',
    'idempotency_keys',
    'stamps',
    'redemptions',
    'visits',
    'qr_tokens',
    'rewards',
    'stamp_programs',
    'menu_items',
    'menu_categories',
    'opening_hours',
    'merchant_members',
    'merchants',
    'merchant_types',
    'verification_tokens',
    'sessions',
    'users',
  ]
    .map((table) => `"${table}"`)
    .join(', ')} RESTART IDENTITY CASCADE`,
);

beforeEach(async () => {
  await db.execute(truncateSql);
});

afterEach(async () => {
  await db.execute(truncateSql);
});

describe('PostgreSQL de integración', () => {
  it('GET /api/health/ready consulta el PostgreSQL real con Supertest', async () => {
    const app = createApp({
      env: { TRUST_PROXY_HOPS: 0, PROXY_SECRET: undefined },
      checkDatabase: () => pingDatabase(db),
    });

    await request(app).get('/api/health/ready').expect(200, { status: 'ok' });
  });

  it('rn02 rechaza una segunda visita del cliente al comercio en la misma fecha', async () => {
    const clock = new TestClock(new Date('2026-12-03T15:00:00.000Z'));
    const customer = await createUser(db);
    const merchant = await createMerchant(db);
    const staff = await createUser(db, { name: 'Personal de prueba' });
    await createMerchantMember(db, merchant.id, { userId: staff.id, role: 'staff' });

    await createVisit(db, {
      customerId: customer.id,
      merchantId: merchant.id,
      staffId: staff.id,
      businessDate: '2026-12-03',
      clock,
    });

    await expect(
      createVisit(db, {
        customerId: customer.id,
        merchantId: merchant.id,
        staffId: staff.id,
        businessDate: '2026-12-03',
        clock,
      }),
    ).rejects.toMatchObject({
      cause: {
        code: '23505',
        constraint: 'uq_visits_customer_merchant_business_date',
      },
    });
  });
});

afterAll(async () => db.$client.end());
