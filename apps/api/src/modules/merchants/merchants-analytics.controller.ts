import {
  merchantAnalyticsCustomersResponseSchema,
  merchantAnalyticsDiagnosisResponseSchema,
  merchantAnalyticsExportQuerySchema,
  merchantAnalyticsLoyaltyResponseSchema,
  merchantAnalyticsOperationsResponseSchema,
  merchantAnalyticsOverviewResponseSchema,
  merchantAnalyticsQuerySchema,
  merchantOkrTargetsResponseSchema,
  upsertMerchantOkrTargetsRequestSchema,
} from '@cartio/shared';
import type { Request, Response } from 'express';
import { ApiError } from '../../middlewares/problem.ts';
import type { MerchantAnalyticsService } from './merchants-analytics.service.ts';
import { MerchantMetricsNotFoundError } from './merchants-metrics.service.ts';

const merchantNotFound = () => new ApiError(404, 'not_found', 'No encontramos este comercio');

function toApiError(error: unknown): never {
  if (error instanceof MerchantMetricsNotFoundError) throw merchantNotFound();
  throw error;
}

function requireMerchantId(req: Request): string {
  const merchantId = req.membership?.merchantId;
  if (!merchantId) throw merchantNotFound();
  return merchantId.toLowerCase();
}

export function createMerchantAnalyticsController(service: MerchantAnalyticsService) {
  return {
    async overview(req: Request, res: Response) {
      const query = merchantAnalyticsQuerySchema.parse(req.query);
      const data = await service.getOverview(requireMerchantId(req), query).catch(toApiError);
      res.status(200).json(merchantAnalyticsOverviewResponseSchema.parse(data));
    },

    async operations(req: Request, res: Response) {
      const query = merchantAnalyticsQuerySchema.parse(req.query);
      const data = await service.getOperations(requireMerchantId(req), query).catch(toApiError);
      res.status(200).json(merchantAnalyticsOperationsResponseSchema.parse(data));
    },

    async customers(req: Request, res: Response) {
      const query = merchantAnalyticsQuerySchema.parse(req.query);
      const data = await service.getCustomers(requireMerchantId(req), query).catch(toApiError);
      res.status(200).json(merchantAnalyticsCustomersResponseSchema.parse(data));
    },

    async loyalty(req: Request, res: Response) {
      const query = merchantAnalyticsQuerySchema.parse(req.query);
      const data = await service.getLoyalty(requireMerchantId(req), query).catch(toApiError);
      res.status(200).json(merchantAnalyticsLoyaltyResponseSchema.parse(data));
    },

    async diagnosis(req: Request, res: Response) {
      const query = merchantAnalyticsQuerySchema.parse(req.query);
      const data = await service.getDiagnosis(requireMerchantId(req), query).catch(toApiError);
      res.status(200).json(merchantAnalyticsDiagnosisResponseSchema.parse(data));
    },

    async getGoals(req: Request, res: Response) {
      const data = await service.getGoals(requireMerchantId(req)).catch(toApiError);
      res.status(200).json(merchantOkrTargetsResponseSchema.parse(data));
    },

    async upsertGoals(req: Request, res: Response) {
      const merchantId = requireMerchantId(req);
      const userId = req.user?.id;
      if (!userId) throw merchantNotFound();
      const body = upsertMerchantOkrTargetsRequestSchema.parse(req.body);
      const data = await service.upsertGoals(merchantId, userId, body).catch(toApiError);
      res.status(200).json(merchantOkrTargetsResponseSchema.parse(data));
    },

    async exportReport(req: Request, res: Response) {
      const query = merchantAnalyticsExportQuerySchema.parse(req.query);
      const file = await service.exportReport(requireMerchantId(req), query).catch(toApiError);
      res.setHeader('Content-Type', file.contentType);
      res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
      res.status(200).send(file.body);
    },
  };
}
