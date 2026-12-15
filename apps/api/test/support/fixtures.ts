import { randomUUID } from 'node:crypto';
import type { Db } from '../../src/db/client.ts';
import {
  menuCategories,
  menuItems,
  merchantMembers,
  merchantTypes,
  merchants,
  qrTokens,
  stamps,
  users,
  visits,
} from '../../src/db/schema/index.ts';
import type { TestClock } from './test-clock.ts';

export async function createUser(db: Db, overrides: Partial<typeof users.$inferInsert> = {}) {
  const [user] = await db
    .insert(users)
    .values({
      email: `${randomUUID()}@example.test`,
      passwordHash: 'test-password-hash',
      name: 'Cliente de prueba',
      ...overrides,
    })
    .returning();
  if (!user) throw new Error('No se pudo crear el usuario de prueba');
  return user;
}

export async function createMerchant(
  db: Db,
  overrides: Partial<typeof merchants.$inferInsert> = {},
) {
  await db
    .insert(merchantTypes)
    .values({ slug: 'test_cafe', name: 'Cafetería de prueba' })
    .onConflictDoNothing();
  const [merchant] = await db
    .insert(merchants)
    .values({
      name: 'Comercio de prueba',
      slug: `comercio-${randomUUID()}`,
      typeSlug: 'test_cafe',
      address: 'Calle de prueba 123',
      location: { x: -58.3816, y: -34.6037 },
      priceRange: 2,
      ...overrides,
    })
    .returning();
  if (!merchant) throw new Error('No se pudo crear el comercio de prueba');
  return merchant;
}

export async function createMerchantMember(
  db: Db,
  merchantId: string,
  overrides: Partial<typeof merchantMembers.$inferInsert> = {},
) {
  const user = overrides.userId ? undefined : await createUser(db, { name: 'Personal de prueba' });
  const [member] = await db
    .insert(merchantMembers)
    .values({
      userId: overrides.userId ?? user!.id,
      merchantId,
      role: 'staff',
      ...overrides,
    })
    .returning();
  if (!member) throw new Error('No se pudo crear el miembro de prueba');
  return member;
}

export async function createMenuItem(
  db: Db,
  merchantId: string,
  overrides: Partial<typeof menuItems.$inferInsert> = {},
) {
  const [category] = await db
    .insert(menuCategories)
    .values({ merchantId, name: 'Platos de prueba' })
    .onConflictDoUpdate({
      target: [menuCategories.merchantId, menuCategories.name],
      set: { name: 'Platos de prueba' },
    })
    .returning();
  if (!category) throw new Error('No se pudo crear la categoría de prueba');
  const [item] = await db
    .insert(menuItems)
    .values({
      merchantId,
      categoryId: category.id,
      name: 'Plato de prueba',
      priceCents: 1500,
      ...overrides,
    })
    .returning();
  if (!item) throw new Error('No se pudo crear el plato de prueba');
  return item;
}

export async function createVisit(
  db: Db,
  input: {
    customerId: string;
    merchantId: string;
    staffId: string;
    businessDate: string;
    clock?: TestClock;
  },
) {
  const now = input.clock?.now() ?? new Date();
  const tokenJti = randomUUID();
  await db.insert(qrTokens).values({
    jti: tokenJti,
    type: 'merchant',
    merchantId: input.merchantId,
    issuedBy: input.staffId,
    issuedAt: now,
    expiresAt: new Date(now.getTime() + 60_000),
    usedAt: now,
    usedBy: input.customerId,
  });
  const [visit] = await db
    .insert(visits)
    .values({
      customerId: input.customerId,
      merchantId: input.merchantId,
      staffId: input.staffId,
      tokenJti,
      method: 'customer_scans',
      businessDate: input.businessDate,
    })
    .returning();
  if (!visit) throw new Error('No se pudo crear la visita de prueba');
  return visit;
}

export async function createStamp(db: Db, visit: typeof visits.$inferSelect, clock?: TestClock) {
  const createdAt = clock?.now() ?? new Date();
  const [stamp] = await db
    .insert(stamps)
    .values({
      customerId: visit.customerId,
      merchantId: visit.merchantId,
      visitId: visit.id,
      createdAt,
      expiresAt: new Date(createdAt.getTime() + 180 * 24 * 60 * 60 * 1000),
    })
    .returning();
  if (!stamp) throw new Error('No se pudo crear el sello de prueba');
  return stamp;
}
