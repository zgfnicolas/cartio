import { eq } from 'drizzle-orm';
import type { CreateMerchantRequest } from '@cartio/shared';
import type { Db } from '../../db/client.ts';
import {
  merchantMembers,
  merchants,
  merchantTypes,
  openingHours,
  stampPrograms,
} from '../../db/schema/index.ts';

export function createAdminMerchantTransaction(db: Pick<Db, 'select' | 'insert'>) {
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
  };
}

export type AdminMerchantTransaction = ReturnType<typeof createAdminMerchantTransaction>;
