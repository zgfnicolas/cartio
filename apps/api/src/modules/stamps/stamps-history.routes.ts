import { merchantVisitHistoryQuerySchema, visitHistoryQuerySchema } from '@cartio/shared';
import { Router, type RequestHandler } from 'express';
import {
  requireMembership,
  requireRole,
  type FindMembership,
} from '../../middlewares/authorization.ts';
import { createVisitHistoryController } from './stamps-history.controller.ts';
import type { VisitHistoryService } from './stamps-history.service.ts';

export const visitHistoryPaths = {
  customer: '/visits',
  merchant: '/:merchantId/visits',
} as const;

export function createCustomerVisitHistoryRouter(
  service: VisitHistoryService,
  authenticate: RequestHandler,
) {
  const router = Router();
  const controller = createVisitHistoryController(service);
  router.get(
    visitHistoryPaths.customer,
    authenticate,
    requireRole('customer'),
    async (req, res) => {
      await controller.listCustomer(req.user?.id, visitHistoryQuerySchema.parse(req.query), res);
    },
  );
  return router;
}

export function createMerchantVisitHistoryRouter(
  service: VisitHistoryService,
  authenticate: RequestHandler,
  membership: FindMembership,
) {
  const router = Router();
  const controller = createVisitHistoryController(service);
  router.get(
    visitHistoryPaths.merchant,
    authenticate,
    requireMembership(['owner'], membership),
    async (req, res) => {
      await controller.listMerchant(
        req.membership?.merchantId,
        merchantVisitHistoryQuerySchema.parse(req.query),
        res,
      );
    },
  );
  return router;
}
