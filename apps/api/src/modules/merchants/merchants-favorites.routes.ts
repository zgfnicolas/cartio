import { favoriteMerchantParamsSchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import { createMerchantFavoritesController } from './merchants-favorites.controller.ts';
import type { MerchantFavoritesService } from './merchants-favorites.service.ts';

export const favoritePaths = {
  base: '/api/v1/me/favorites',
  list: '/',
  item: '/:merchantId',
} as const;

export function createMerchantFavoritesRouter(
  service: MerchantFavoritesService,
  authenticate: RequestHandler,
): Router {
  const router = Router();
  const controller = createMerchantFavoritesController(service);
  // docs/roles.md: solo clientes (RN-27), también sin verificar el email (RN-22); RN-08 no restringe favoritos.
  const customerOnly = [authenticate, requireRole('customer')];

  // docs/sad.md: los datos del usuario nunca se cachean en el proxy ni en el navegador.
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get(favoritePaths.list, ...customerOnly, async (req, res) => {
    await controller.list(req.user?.id, res);
  });

  router.put(favoritePaths.item, ...customerOnly, async (req, res) => {
    const { merchantId } = favoriteMerchantParamsSchema.parse(req.params);
    await controller.add(req.user?.id, merchantId, res);
  });

  router.delete(favoritePaths.item, ...customerOnly, async (req, res) => {
    const { merchantId } = favoriteMerchantParamsSchema.parse(req.params);
    await controller.remove(req.user?.id, merchantId, res);
  });

  return router;
}
