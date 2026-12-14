import {
  customerVisitHistoryResponseSchema,
  merchantVisitHistoryResponseSchema,
  type MerchantVisitHistoryQuery,
  type VisitHistoryQuery,
} from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  InvalidVisitHistoryCursorError,
  type VisitHistoryService,
} from './stamps-history.service.ts';

function toApiError(error: unknown): never {
  if (error instanceof InvalidVisitHistoryCursorError) {
    throw new ApiError(400, 'invalid_cursor', 'El cursor de paginación es inválido');
  }
  throw error;
}

export function createVisitHistoryController(service: VisitHistoryService) {
  return {
    async listCustomer(customerId: string | undefined, query: VisitHistoryQuery, res: Response) {
      if (!customerId) throw new ApiError(401, 'unauthenticated', 'Iniciá sesión para continuar');
      const page = await service.listCustomer(customerId, query).catch(toApiError);
      res.status(200).json(customerVisitHistoryResponseSchema.parse(page));
    },
    async listMerchant(
      merchantId: string | undefined,
      query: MerchantVisitHistoryQuery,
      res: Response,
    ) {
      if (!merchantId) throw new ApiError(404, 'not_found', 'No encontramos este comercio');
      const page = await service.listMerchant(merchantId, query).catch(toApiError);
      res.status(200).json(merchantVisitHistoryResponseSchema.parse(page));
    },
  };
}
