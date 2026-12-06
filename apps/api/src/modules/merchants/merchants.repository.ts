import type { UpdateMerchantProfileRequest } from '@cartio/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, merchants, openingHours, users } from '../../db/schema/index.ts';

const publicColumns = {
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
};

const forMember = (userId: string, merchantId: string) =>
  and(eq(merchantMembers.userId, userId), eq(merchantMembers.merchantId, merchantId));

function findOpeningHours(db: Pick<Db, 'select'>, merchantId: string) {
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

export function createMerchantRepository(db: Db) {
  return {
    async findPublicBySlug(slug: string) {
      const [merchant] = await db
        .select(publicColumns)
        .from(merchants)
        .where(and(eq(merchants.slug, slug), eq(merchants.active, true)));
      return merchant && { ...merchant, openingHours: await findOpeningHours(db, merchant.id) };
    },

    async findMembership(userId: string, merchantId: string) {
      const [member] = await db
        .select({ role: merchantMembers.role, merchantActive: merchants.active })
        .from(merchantMembers)
        .innerJoin(merchants, eq(merchants.id, merchantMembers.merchantId))
        .where(forMember(userId, merchantId));
      return member ?? null;
    },

    async updateOwnedProfile(
      userId: string,
      merchantId: string,
      { location, ...patch }: UpdateMerchantProfileRequest,
      now: Date,
    ) {
      return db.transaction(async (tx) => {
        // Orden compartido con la baja y el alta: primero el usuario, después el comercio y su membresía.
        const [user] = await tx
          .select({ id: users.id })
          .from(users)
          .where(
            and(
              eq(users.id, userId),
              eq(users.role, 'customer'),
              isNull(users.deactivatedAt),
              isNotNull(users.emailVerifiedAt),
            ),
          )
          .for('update');
        if (!user) return undefined;

        const [merchant] = await tx
          .select({ id: merchants.id })
          .from(merchants)
          .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
          .for('update');
        if (!merchant) return undefined;

        const [owner] = await tx
          .select({ userId: merchantMembers.userId })
          .from(merchantMembers)
          .where(and(forMember(userId, merchantId), eq(merchantMembers.role, 'owner')))
          .for('update');
        if (!owner) return undefined;

        const [updated] = await tx
          .update(merchants)
          .set({
            ...patch,
            ...(location && { location: { x: location.longitude, y: location.latitude } }),
            updatedAt: now,
          })
          .where(eq(merchants.id, merchantId))
          .returning(publicColumns);
        return updated && { ...updated, openingHours: await findOpeningHours(tx, updated.id) };
      });
    },
  };
}

export type MerchantRepository = ReturnType<typeof createMerchantRepository>;
