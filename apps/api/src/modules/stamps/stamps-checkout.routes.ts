import { checkoutQrRequestSchema, visitIdempotencyKeySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import {
  requireMembership,
  requireRole,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createCheckoutController } from './stamps-checkout.controller.ts';
import type { CheckoutService } from './stamps-checkout.service.ts';

export const checkoutPaths = {
  customerQr: '/qr',
  preview: '/:merchantId/visits/preview',
  confirm: '/:merchantId/visits',
} as const;

export function createCustomerQrRouter(service: CheckoutService, authenticate: RequestHandler) {
  const router = Router();
  const controller = createCheckoutController(service);
  router.post(
    checkoutPaths.customerQr,
    authenticate,
    requireRole('customer'),
    requireVerified(),
    async (req, res) => {
      await controller.issue(req.user?.id, res);
    },
  );
  return router;
}

export function createCheckoutRouter(
  service: CheckoutService,
  authenticate: RequestHandler,
  membership: FindMembership,
) {
  const router = Router();
  const controller = createCheckoutController(service);
  const memberOnly = [
    authenticate,
    requireMembership(['owner', 'staff'], membership),
    requireVerified(),
  ];
  router.post(checkoutPaths.preview, ...memberOnly, async (req, res) => {
    const { token } = checkoutQrRequestSchema.parse(req.body);
    await controller.preview(req.user?.id, req.membership?.merchantId, token, res);
  });
  router.post(checkoutPaths.confirm, ...memberOnly, async (req, res) => {
    const { token } = checkoutQrRequestSchema.parse(req.body);
    const key = visitIdempotencyKeySchema.optional().parse(req.get('Idempotency-Key'));
    await controller.confirm(req.user?.id, req.membership?.merchantId, token, key, res);
  });
  return router;
}
