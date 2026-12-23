import type { ImageStorage } from '../../lib/storage/storage.ts';
import type { MerchantFavoritesRepository } from './merchants-favorites.repository.ts';
import { isOpenNow, wallClockAt } from './merchants-hours.rules.ts';
import { toScoreSummary } from './merchants-score.rules.ts';
import { toMerchantImages } from './merchants.service.ts';

export class FavoriteCustomerNotFoundError extends Error {}
export class FavoriteMerchantNotFoundError extends Error {}

export type MerchantFavoritesServiceDeps = {
  repository: Pick<
    MerchantFavoritesRepository,
    'listActiveByCustomer' | 'listActiveMerchantIds' | 'transaction' | 'remove'
  >;
  storage: Pick<ImageStorage, 'publicUrl'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

// Tope de favoritos que el asistente considera (#334): sobra para una persona y acota la consulta.
export const ASSISTANT_FAVORITES_LIMIT = 100;

export function createMerchantFavoritesService({
  repository,
  storage,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantFavoritesServiceDeps) {
  return {
    async listFavorites(customerId: string) {
      const rows = await repository.listActiveByCustomer(customerId);
      const clock = wallClockAt(now(), timeZone);
      const items = rows.map(
        ({
          logoPath,
          coverPath,
          openingHours,
          scoreSum,
          reviewCount,
          favoritedAt,
          ...merchant
        }) => ({
          ...merchant,
          ...toMerchantImages({ logoPath, coverPath }, storage),
          ...toScoreSummary(scoreSum, reviewCount),
          // RN-40 / RN-41: "abierto ahora" en hora de Argentina con el reloj inyectado.
          openNow: isOpenNow(openingHours, clock),
          favoritedAt: favoritedAt.toISOString(),
        }),
      );
      return { items };
    },

    // Ids de los favoritos activos del propio cliente para el asistente (#334, RN-24). El id sale de la
    // sesión del servidor, nunca de un argumento del modelo. Sin favoritos devuelve `[]`.
    async listActiveMerchantIds(customerId: string): Promise<string[]> {
      return repository.listActiveMerchantIds(customerId, ASSISTANT_FAVORITES_LIMIT);
    },

    async addFavorite(customerId: string, merchantId: string): Promise<void> {
      await repository.transaction(async (tx) => {
        // RN-22: el cliente puede marcar favoritos aunque no haya verificado su email.
        if (!(await tx.hasActiveCustomer(customerId))) {
          throw new FavoriteCustomerNotFoundError();
        }
        // RN-24: un comercio desactivado o inexistente no se puede marcar como favorito.
        if (!(await tx.hasActiveMerchant(merchantId))) {
          throw new FavoriteMerchantNotFoundError();
        }
        await tx.insertIfAbsent(customerId, merchantId, now());
      });
    },

    async removeFavorite(customerId: string, merchantId: string): Promise<void> {
      await repository.remove(customerId, merchantId);
    },
  };
}

export type MerchantFavoritesService = ReturnType<typeof createMerchantFavoritesService>;
