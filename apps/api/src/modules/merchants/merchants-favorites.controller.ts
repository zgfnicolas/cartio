import { favoriteListResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  FavoriteCustomerNotFoundError,
  FavoriteMerchantNotFoundError,
  type MerchantFavoritesService,
} from './merchants-favorites.service.ts';

const unauthenticated = () => new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof FavoriteCustomerNotFoundError) throw unauthenticated();
  if (error instanceof FavoriteMerchantNotFoundError) throw merchantNotFound();
  throw error;
}

export function createMerchantFavoritesController(service: MerchantFavoritesService) {
  function requireUserId(userId: string | undefined): string {
    if (!userId) throw unauthenticated();
    return userId;
  }

  return {
    async list(userId: string | undefined, res: Response) {
      const favorites = await service.listFavorites(requireUserId(userId));
      res.status(200).json(favoriteListResponseSchema.parse(favorites));
    },

    async add(userId: string | undefined, merchantId: string, res: Response) {
      await service.addFavorite(requireUserId(userId), merchantId.toLowerCase()).catch(toApiError);
      res.status(204).end();
    },

    async remove(userId: string | undefined, merchantId: string, res: Response) {
      await service.removeFavorite(requireUserId(userId), merchantId.toLowerCase());
      res.status(204).end();
    },
  };
}
