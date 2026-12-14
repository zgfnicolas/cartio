import type { MerchantImageKind, OpeningHours, UpdateMerchantProfileRequest } from '@cartio/shared';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { merchantMembers, merchants, openingHours, users } from '../../db/schema/index.ts';

const imageColumns = { logoPath: merchants.logoUrl, coverPath: merchants.coverUrl };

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
  scoreSum: merchants.scoreSum,
  reviewCount: merchants.reviewCount,
  ...imageColumns,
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

export async function lockOwnedMerchant(
  db: Pick<Db, 'select'>,
  userId: string,
  merchantId: string,
) {
  // Primero se bloquea el usuario, después el comercio y su membresía, como en el #43.
  const [user] = await db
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

  return lockActiveOwnedMerchant(db, userId, merchantId);
}

// Quien llama ya bloqueó al usuario y comprobó que es un cliente activo y verificado.
export async function lockActiveOwnedMerchant(
  db: Pick<Db, 'select'>,
  userId: string,
  merchantId: string,
) {
  const [merchant] = await db
    .select(imageColumns)
    .from(merchants)
    .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
    .for('update');
  if (!merchant) return undefined;

  const [owner] = await db
    .select({ userId: merchantMembers.userId })
    .from(merchantMembers)
    .where(and(forMember(userId, merchantId), eq(merchantMembers.role, 'owner')))
    .for('update');
  return owner && merchant;
}

function createMerchantImageTransaction(db: Pick<Db, 'select' | 'update'>) {
  return {
    lockOwnedMerchant: (userId: string, merchantId: string) =>
      lockOwnedMerchant(db, userId, merchantId),

    async setImagePath(merchantId: string, kind: MerchantImageKind, path: string, now: Date) {
      const [merchant] = await db
        .update(merchants)
        .set({ ...(kind === 'logo' ? { logoUrl: path } : { coverUrl: path }), updatedAt: now })
        .where(eq(merchants.id, merchantId))
        .returning(imageColumns);
      return merchant;
    },
  };
}

export type MerchantImageTransaction = ReturnType<typeof createMerchantImageTransaction>;

export function createMerchantRepository(db: Db) {
  return {
    async findOwnedById(userId: string, merchantId: string) {
      const [merchant] = await db
        .select(publicColumns)
        .from(merchants)
        .innerJoin(
          merchantMembers,
          and(
            eq(merchantMembers.merchantId, merchants.id),
            eq(merchantMembers.userId, userId),
            eq(merchantMembers.role, 'owner'),
          ),
        )
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)));
      return merchant && { ...merchant, openingHours: await findOpeningHours(db, merchant.id) };
    },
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
        if (!(await lockOwnedMerchant(tx, userId, merchantId))) return undefined;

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

    async replaceOpeningHours(
      userId: string,
      merchantId: string,
      hours: readonly OpeningHours[],
      now: Date,
    ) {
      return db.transaction(async (tx) => {
        if (!(await lockOwnedMerchant(tx, userId, merchantId))) return undefined;

        // La semana se reemplaza entera dentro de la misma transacción: nadie la ve a medias.
        await tx.delete(openingHours).where(eq(openingHours.merchantId, merchantId));
        if (hours.length > 0) {
          await tx.insert(openingHours).values(
            hours.map(({ dayOfWeek, opensAt, closesAt }) => ({
              merchantId,
              dayOfWeek,
              opensAt,
              closesAt,
            })),
          );
        }
        const [updated] = await tx
          .update(merchants)
          .set({ updatedAt: now })
          .where(eq(merchants.id, merchantId))
          .returning(publicColumns);
        return updated && { ...updated, openingHours: await findOpeningHours(tx, updated.id) };
      });
    },

    imageTransaction<T>(operation: (transaction: MerchantImageTransaction) => Promise<T>) {
      return db.transaction((tx) => operation(createMerchantImageTransaction(tx)));
    },
  };
}

export type MerchantRepository = ReturnType<typeof createMerchantRepository>;
