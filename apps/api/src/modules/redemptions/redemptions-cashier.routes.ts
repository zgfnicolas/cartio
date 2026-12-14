import { cashierRedemptionCodeRequestSchema, redemptionIdempotencyKeySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createCashierRedemptionController } from './redemptions-cashier.controller.ts';
import type { CashierRedemptionService } from './redemptions-cashier.service.ts';

export const cashierRedemptionPaths = {
  pending: '/:merchantId/redemptions/pending',
  preview: '/:merchantId/redemptions/preview',
  deliver: '/:merchantId/redemptions/deliver',
} as const;

export const emptyCashierRedemptionQuerySchema = z.strictObject({});

export function createCashierRedemptionsRouter(
  service: CashierRedemptionService,
  authenticate: RequestHandler,
  findMembership: FindMembership,
) {
  const router = Router();
  const controller = createCashierRedemptionController(service);
  // RN-22, RN-24, RN-27: solo dueños o empleados con email verificado de un comercio activo.
  const memberOnly = [
    authenticate,
    requireMembership(['owner', 'staff'], findMembership),
    requireVerified(),
  ];

  // RN-07 y docs/roles.md: pendientes del comercio solo para consultar (sin código).
  router.get(cashierRedemptionPaths.pending, ...memberOnly, async (req, res) => {
    emptyCashierRedemptionQuerySchema.parse(req.query);
    await controller.listPending(req.user?.id, req.membership?.merchantId, res);
  });

  // HU-14 y RN-07: busca el canje pendiente ingresando el código de 6 dígitos en el cuerpo.
  router.post(cashierRedemptionPaths.preview, ...memberOnly, async (req, res) => {
    emptyCashierRedemptionQuerySchema.parse(req.query);
    const body = cashierRedemptionCodeRequestSchema.parse(req.body);
    await controller.preview(req.user?.id, req.membership?.merchantId, body, res);
  });

  // RN-07, RN-08 y RN-09: entrega atómica descontando los sellos que vencen antes.
  router.post(cashierRedemptionPaths.deliver, ...memberOnly, async (req, res) => {
    emptyCashierRedemptionQuerySchema.parse(req.query);
    const body = cashierRedemptionCodeRequestSchema.parse(req.body);
    const key = redemptionIdempotencyKeySchema.optional().parse(req.get('Idempotency-Key'));
    await controller.deliver(req.user?.id, req.membership?.merchantId, body, key, res);
  });

  return router;
}
