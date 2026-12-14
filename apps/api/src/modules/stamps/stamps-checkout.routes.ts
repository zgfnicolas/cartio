import {
  checkoutQrRequestSchema,
  merchantQrScanRequestSchema,
  visitIdempotencyKeySchema,
} from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  requireMembership,
  requireRole,
  requireVerified,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { ApiError } from '../../middlewares/problem.ts';
import { createCheckoutController } from './stamps-checkout.controller.ts';
import type { CheckoutService } from './stamps-checkout.service.ts';

export const checkoutPaths = {
  customerQr: '/qr',
  preview: '/:merchantId/visits/preview',
  confirm: '/:merchantId/visits',
  merchantQr: '/:merchantId/qr',
  merchantQrStatus: '/:merchantId/qr/:jti',
  scanMerchantQr: '/:merchantId/visits/scan',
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
  consumeMerchantScan: (customerId: string) => void,
) {
  const router = Router();
  const controller = createCheckoutController(service);
  const memberOnly = [
    authenticate,
    requireMembership(['owner', 'staff'], membership),
    requireVerified(),
  ];
  router.post(checkoutPaths.merchantQr, ...memberOnly, async (req, res) => {
    await controller.issueMerchant(req.user?.id, req.membership?.merchantId, res);
  });
  router.get(checkoutPaths.merchantQrStatus, ...memberOnly, async (req, res) => {
    const jti = z.uuid().parse(req.params.jti);
    await controller.merchantStatus(req.user?.id, req.membership?.merchantId, jti, res);
  });
  router.post(
    checkoutPaths.scanMerchantQr,
    authenticate,
    requireRole('customer'),
    requireVerified(),
    async (req, res) => {
      if (!req.user) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      consumeMerchantScan(req.user.id);
      const merchantId = z.uuid().parse(req.params.merchantId);
      const body = merchantQrScanRequestSchema.parse(req.body);
      const key = visitIdempotencyKeySchema.optional().parse(req.get('Idempotency-Key'));
      await controller.scanMerchant(req.user.id, merchantId, body, key, res);
    },
  );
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
