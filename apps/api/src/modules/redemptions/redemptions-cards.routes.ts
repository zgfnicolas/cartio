import { stampCardsQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { requireRole } from '../../middlewares/authorization.ts';
import { createStampCardsController } from './redemptions-cards.controller.ts';
import type { StampCardsService } from './redemptions-cards.service.ts';

export const stampCardsPath = '/stamp-cards';

export function createStampCardsRouter(service: StampCardsService, authenticate: RequestHandler) {
  const router = Router();
  const list = createStampCardsController(service);
  // RN-27: la consulta pertenece al cliente de la sesión.
  router.get(stampCardsPath, authenticate, requireRole('customer'), async (req, res) => {
    stampCardsQuerySchema.parse(req.query);
    await list(req.user?.id, res);
  });
  return router;
}
