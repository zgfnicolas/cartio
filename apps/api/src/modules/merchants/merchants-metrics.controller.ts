import { merchantMetricsResponseSchema } from '@cartio/shared';
import type { Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import {
  MerchantMetricsNotFoundError,
  type MerchantMetricsService,
} from './merchants-metrics.service.ts';

const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof MerchantMetricsNotFoundError) throw merchantNotFound();
  throw error;
}

export function createMerchantMetricsController(service: MerchantMetricsService) {
  return {
    async get(merchantId: string | undefined, res: Response) {
      if (!merchantId) throw merchantNotFound();
      const metrics = await service.getMerchantMetrics(merchantId.toLowerCase()).catch(toApiError);
      res.status(200).json(merchantMetricsResponseSchema.parse(metrics));
    },
  };
}
