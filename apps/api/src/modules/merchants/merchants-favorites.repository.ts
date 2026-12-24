import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { favorites, merchants, openingHours, users } from '../../db/schema/index.ts';
import type { OpeningHourRange } from './merchants-hours.rules.ts';

type TransactionDb = Parameters<Parameters<Db['transaction']>[0]>[0];

function createFavoriteTransaction(tx: TransactionDb) {
  return {
    async hasActiveCustomer(customerId: string): Promise<boolean> {
      // RN-22, RN-23, RN-27: cliente activo (también sin verificar). Se bloquea primero el usuario como en baja (#41).
      const [customer] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(eq(users.id, customerId), eq(users.role, 'customer'), isNull(users.deactivatedAt)),
        )
        .for('share');
      return customer !== undefined;
    },

    async hasActiveMerchant(merchantId: string): Promise<boolean> {
      // RN-24: solo comercios activos se pueden marcar como favoritos.
      const [merchant] = await tx
        .select({ id: merchants.id })
        .from(merchants)
        .where(and(eq(merchants.id, merchantId), eq(merchants.active, true)))
        .for('share');
      return merchant !== undefined;
    },

    async insertIfAbsent(customerId: string, merchantId: string, createdAt: Date): Promise<void> {
      await tx
        .insert(favorites)
        .values({ customerId, merchantId, createdAt })
        .onConflictDoNothing({ target: [favorites.customerId, favorites.merchantId] });
    },
  };
}

export type FavoriteTransaction = ReturnType<typeof createFavoriteTransaction>;

export function createMerchantFavoritesRepository(db: Db) {
  return {
    async listActiveByCustomer(customerId: string) {
      // RN-24: los comercios desactivados no aparecen en el listado de favoritos.
      const rows = await db
        .select({
          id: merchants.id,
          slug: merchants.slug,
          name: merchants.name,
          typeSlug: merchants.typeSlug,
          address: merchants.address,
          priceRange: merchants.priceRange,
          logoPath: merchants.logoUrl,
          coverPath: merchants.coverUrl,
          scoreSum: merchants.scoreSum,
          reviewCount: merchants.reviewCount,
          favoritedAt: favorites.createdAt,
        })
        .from(favorites)
        .innerJoin(merchants, eq(merchants.id, favorites.merchantId))
        .where(and(eq(favorites.customerId, customerId), eq(merchants.active, true)))
        .orderBy(desc(favorites.createdAt), asc(favorites.merchantId));

      if (rows.length === 0) return [];

      // Carga en lote de los horarios para evitar N+1 al calcular "abierto ahora" (RN-41).
      const hoursRows = await db
        .select({
          merchantId: openingHours.merchantId,
          dayOfWeek: openingHours.dayOfWeek,
          opensAt: openingHours.opensAt,
          closesAt: openingHours.closesAt,
        })
        .from(openingHours)
        .where(
          inArray(
            openingHours.merchantId,
            rows.map((row) => row.id),
          ),
        );

      const hoursByMerchant = new Map<string, OpeningHourRange[]>();
      for (const { merchantId, dayOfWeek, opensAt, closesAt } of hoursRows) {
        const list = hoursByMerchant.get(merchantId);
        const range = { dayOfWeek, opensAt, closesAt };
        if (list) list.push(range);
        else hoursByMerchant.set(merchantId, [range]);
      }

      return rows.map((row) => ({
        ...row,
        openingHours: hoursByMerchant.get(row.id) ?? [],
      }));
    },

    // Solo los ids de los favoritos activos, los más recientes primero (#334, RN-24). El asistente los
    // usa para acotar su búsqueda: el horario y el puntaje salen de su propia consulta.
    async listActiveMerchantIds(customerId: string, limit: number): Promise<string[]> {
      const rows = await db
        .select({ merchantId: favorites.merchantId })
        .from(favorites)
        .innerJoin(merchants, eq(merchants.id, favorites.merchantId))
        .where(and(eq(favorites.customerId, customerId), eq(merchants.active, true)))
        .orderBy(desc(favorites.createdAt), asc(favorites.merchantId))
        .limit(limit);
      return rows.map((row) => row.merchantId);
    },

    transaction<T>(operation: (transaction: FavoriteTransaction) => Promise<T>): Promise<T> {
      return db.transaction((tx) => operation(createFavoriteTransaction(tx)));
    },

    async remove(customerId: string, merchantId: string): Promise<void> {
      await db
        .delete(favorites)
        .where(and(eq(favorites.customerId, customerId), eq(favorites.merchantId, merchantId)));
    },
  };
}

export type MerchantFavoritesRepository = ReturnType<typeof createMerchantFavoritesRepository>;
