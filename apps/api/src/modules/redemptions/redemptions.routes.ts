import {
  createRedemptionRequestSchema,
  customerRedemptionsQuerySchema,
  redemptionIdempotencyKeySchema,
  redemptionItemParamsSchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import { requireRole, requireVerified } from '../../middlewares/authorization.ts';
import { createRedemptionController } from './redemptions.controller.ts';
import type { RedemptionService } from './redemptions.service.ts';

export const customerRedemptionPaths = {
  collection: '/redemptions',
  item: '/redemptions/:redemptionId',
  cancel: '/redemptions/:redemptionId/cancel',
} as const;

export const emptyRedemptionQuerySchema = z.strictObject({});

export function createCustomerRedemptionsRouter(
  service: RedemptionService,
  authenticate: RequestHandler,
) {
  const router = Router();
  const controller = createRedemptionController(service);

  // RN-07, RN-22, RN-27, RNF-08: solo clientes verificados pueden pedir un canje (5/hora).
  router.post(
    customerRedemptionPaths.collection,
    authenticate,
    requireRole('customer'),
    requireVerified(),
    async (req, res) => {
      emptyRedemptionQuerySchema.parse(req.query);
      const body = createRedemptionRequestSchema.parse(req.body);
      const key = redemptionIdempotencyKeySchema.optional().parse(req.get('Idempotency-Key'));
      await controller.request(req.user?.id, body, key, res);
    },
  );

  // docs/roles.md: un cliente puede ver sus canjes también sin el email verificado.
  router.get(
    customerRedemptionPaths.collection,
    authenticate,
    requireRole('customer'),
    async (req, res) => {
      const query = customerRedemptionsQuerySchema.parse(req.query);
      await controller.listForCustomer(req.user?.id, query, res);
    },
  );

  router.get(
    customerRedemptionPaths.item,
    authenticate,
    requireRole('customer'),
    async (req, res) => {
      emptyRedemptionQuerySchema.parse(req.query);
      const { redemptionId } = redemptionItemParamsSchema.parse(req.params);
      await controller.getForCustomer(req.user?.id, redemptionId, res);
    },
  );

  // docs/roles.md: cancelar un canje exige cliente verificado (RN-22).
  router.post(
    customerRedemptionPaths.cancel,
    authenticate,
    requireRole('customer'),
    requireVerified(),
    async (req, res) => {
      emptyRedemptionQuerySchema.parse(req.query);
      const { redemptionId } = redemptionItemParamsSchema.parse(req.params);
      await controller.cancel(req.user?.id, redemptionId, res);
    },
  );

  return router;
}
