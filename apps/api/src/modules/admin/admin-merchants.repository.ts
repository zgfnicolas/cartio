import type { CreateMerchantRequest, UpdateAdminMerchantRequest } from '@cartio/shared';
import { and, desc, eq, ilike, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  merchantMembers,
  merchants,
  merchantTypes,
  openingHours,
  stampPrograms,
  users,
} from '../../db/schema/index.ts';

type SelectDb = Pick<Db, 'select'>;
type TransactionDb = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);

function findOpeningHours(db: SelectDb, merchantId: string) {
  return db
    .select({
      dayOfWeek: openingHours.dayOfWeek,
      opensAt: openingHours.opensAt,
      closesAt: openingHours.closesAt,
    })
    .from(openingHours)
    .where(eq(openingHours.merchantId, merchantId))
    .orderBy(openingHours.dayOfWeek, openingHours.opensAt, openingHours.closesAt);
}

async function findDetailById(db: SelectDb, merchantId: string) {
  const [row] = await db
    .select({
      id: merchants.id,
      slug: merchants.slug,
      name: merchants.name,
      typeSlug: merchants.typeSlug,
      description: merchants.description,
      address: merchants.address,
      location: merchants.location,
      phone: merchants.phone,
      whatsapp: merchants.whatsapp,
      socialLinks: merchants.socialLinks,
      priceRange: merchants.priceRange,
      services: merchants.services,
      paymentMethods: merchants.paymentMethods,
      logoPath: merchants.logoUrl,
      coverPath: merchants.coverUrl,
      active: merchants.active,
      createdAt: merchants.createdAt,
      updatedAt: merchants.updatedAt,
      stampExpirationDays: stampPrograms.expirationDays,
      ownerId: users.id,
      ownerName: users.name,
      ownerEmail: users.email,
    })
    .from(merchants)
    .leftJoin(stampPrograms, eq(stampPrograms.merchantId, merchants.id))
    .leftJoin(
      merchantMembers,
      and(eq(merchantMembers.merchantId, merchants.id), eq(merchantMembers.role, 'owner')),
    )
    .leftJoin(users, eq(users.id, merchantMembers.userId))
    .where(eq(merchants.id, merchantId));

  if (!row) return undefined;
  const hours = await findOpeningHours(db, row.id);
  const { ownerId, ownerName, ownerEmail, stampExpirationDays, ...merchant } = row;
  return {
    ...merchant,
    stampExpirationDays: stampExpirationDays ?? 180,
    owner:
      ownerId && ownerName && ownerEmail
        ? { id: ownerId, name: ownerName, email: ownerEmail }
        : null,
    openingHours: hours,
  };
}

export function createAdminMerchantTransaction(db: TransactionDb) {
  return {
    async hasMerchantType(slug: CreateMerchantRequest['typeSlug']) {
      const [type] = await db
        .select({ slug: merchantTypes.slug })
        .from(merchantTypes)
        .where(eq(merchantTypes.slug, slug));
      return type !== undefined;
    },

    async insertMerchant(
      { name, typeSlug, address, location, priceRange }: CreateMerchantRequest,
      slug: string,
    ) {
      const [merchant] = await db
        .insert(merchants)
        .values({
          name,
          slug,
          typeSlug,
          address,
          priceRange,
          active: true,
          location: { x: location.longitude, y: location.latitude },
        })
        .onConflictDoNothing({ target: merchants.slug })
        .returning({ id: merchants.id, slug: merchants.slug, name: merchants.name });
      return merchant;
    },

    async insertOpeningHours(merchantId: string, hours: CreateMerchantRequest['openingHours']) {
      await db.insert(openingHours).values(hours.map((hour) => ({ merchantId, ...hour })));
    },

    async insertStampProgram(merchantId: string, expirationDays: number) {
      await db.insert(stampPrograms).values({ merchantId, expirationDays });
    },

    async assignOwner(merchantId: string, userId: string) {
      await db.insert(merchantMembers).values({ merchantId, userId, role: 'owner' });
    },

    async lockMerchant(merchantId: string) {
      const [merchant] = await db
        .select({ id: merchants.id, active: merchants.active })
        .from(merchants)
        .where(eq(merchants.id, merchantId))
        .for('update');
      return merchant;
    },

    async updateMerchant(
      merchantId: string,
      { location, openingHours: hours, ...patch }: UpdateAdminMerchantRequest,
      now: Date,
    ) {
      await db
        .update(merchants)
        .set({
          ...patch,
          ...(location && { location: { x: location.longitude, y: location.latitude } }),
          updatedAt: now,
        })
        .where(eq(merchants.id, merchantId));
      if (hours) {
        await db.delete(openingHours).where(eq(openingHours.merchantId, merchantId));
        await db.insert(openingHours).values(hours.map((hour) => ({ merchantId, ...hour })));
      }
    },

    async lockTargetOwnerByEmail(email: string) {
      // Mismo orden de bloqueo que la baja (#41): primero la fila de users antes de merchant_members.
      const [user] = await db
        .select({
          id: users.id,
          role: users.role,
          emailVerifiedAt: users.emailVerifiedAt,
          deactivatedAt: users.deactivatedAt,
        })
        .from(users)
        .where(eq(users.email, email))
        .for('update');
      return user;
    },

    async lockOwnerMembership(merchantId: string) {
      const [owner] = await db
        .select({ userId: merchantMembers.userId })
        .from(merchantMembers)
        .where(and(eq(merchantMembers.merchantId, merchantId), eq(merchantMembers.role, 'owner')))
        .for('update');
      return owner;
    },

    async removeOwnerMembership(merchantId: string, userId: string) {
      await db
        .delete(merchantMembers)
        .where(
          and(
            eq(merchantMembers.merchantId, merchantId),
            eq(merchantMembers.userId, userId),
            eq(merchantMembers.role, 'owner'),
          ),
        );
    },

    async promoteOrAssignOwner(merchantId: string, userId: string) {
      // Si el nuevo dueño ya era empleado en este comercio, se promueve su membresía a owner.
      await db
        .insert(merchantMembers)
        .values({ merchantId, userId, role: 'owner' })
        .onConflictDoUpdate({
          target: [merchantMembers.userId, merchantMembers.merchantId],
          set: { role: 'owner' },
        });
    },

    async setMerchantActive(merchantId: string, active: boolean, now: Date) {
      await db
        .update(merchants)
        .set({ active, updatedAt: now })
        .where(eq(merchants.id, merchantId));
    },

    findDetailById: (merchantId: string) => findDetailById(db, merchantId),
  };
}

export type AdminMerchantTransaction = ReturnType<typeof createAdminMerchantTransaction>;

export function createAdminMerchantRepository(db: Db) {
  return {
    async list(filters: {
      active?: boolean | undefined;
      search?: string | undefined;
      cursor?: { createdAt: string; id: string } | undefined;
      limit: number;
    }) {
      const pattern = filters.search ? `%${escapeLike(filters.search)}%` : undefined;
      const rows = await db
        .select({
          id: merchants.id,
          slug: merchants.slug,
          name: merchants.name,
          typeSlug: merchants.typeSlug,
          address: merchants.address,
          priceRange: merchants.priceRange,
          active: merchants.active,
          createdAt: merchants.createdAt,
          updatedAt: merchants.updatedAt,
          ownerId: users.id,
          ownerName: users.name,
          ownerEmail: users.email,
        })
        .from(merchants)
        .leftJoin(
          merchantMembers,
          and(eq(merchantMembers.merchantId, merchants.id), eq(merchantMembers.role, 'owner')),
        )
        .leftJoin(users, eq(users.id, merchantMembers.userId))
        .where(
          and(
            filters.active === undefined ? undefined : eq(merchants.active, filters.active),
            pattern
              ? or(
                  ilike(merchants.name, pattern),
                  ilike(merchants.slug, pattern),
                  ilike(merchants.address, pattern),
                )
              : undefined,
            filters.cursor
              ? sql`(${merchants.createdAt}, ${merchants.id}) < (${filters.cursor.createdAt}::timestamptz, ${filters.cursor.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(merchants.createdAt), desc(merchants.id))
        .limit(filters.limit + 1);

      return rows.map(({ ownerId, ownerName, ownerEmail, ...row }) => ({
        ...row,
        owner:
          ownerId && ownerName && ownerEmail
            ? { id: ownerId, name: ownerName, email: ownerEmail }
            : null,
      }));
    },

    async counts(search?: string) {
      const pattern = search ? `%${escapeLike(search)}%` : undefined;
      const [row] = await db
        .select({
          active: sql<number>`count(*) filter (where ${merchants.active})::int`,
          inactive: sql<number>`count(*) filter (where not ${merchants.active})::int`,
        })
        .from(merchants)
        .where(
          pattern
            ? or(
                ilike(merchants.name, pattern),
                ilike(merchants.slug, pattern),
                ilike(merchants.address, pattern),
              )
            : undefined,
        );
      return row ?? { active: 0, inactive: 0 };
    },
    findById: (merchantId: string) => findDetailById(db, merchantId),
  };
}

export type AdminMerchantReadRepository = ReturnType<typeof createAdminMerchantRepository>;
