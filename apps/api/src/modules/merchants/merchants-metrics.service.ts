import type { MerchantMetricsResponse } from '@cartio/shared';
import type { MerchantMetricsRepository } from './merchants-metrics.repository.ts';
import {
  buildMetricsWindow,
  fillDailyVisits,
  summarizeReviewMetrics,
} from './merchants-metrics.rules.ts';

export class MerchantMetricsNotFoundError extends Error {}

export type MerchantMetricsServiceDeps = {
  repository: Pick<MerchantMetricsRepository, 'getMetricsSnapshot'>;
  now?: () => Date;
  // El composition root pasa env.BUSINESS_TZ; el default simplifica los tests (RN-40).
  timeZone?: string;
};

export function createMerchantMetricsService({
  repository,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
}: MerchantMetricsServiceDeps) {
  return {
    async getMerchantMetrics(merchantId: string): Promise<MerchantMetricsResponse> {
      const window = buildMetricsWindow(now(), timeZone);
      const snapshot = await repository.getMetricsSnapshot(merchantId, window, timeZone);
      if (!snapshot) throw new MerchantMetricsNotFoundError();

      return {
        period: {
          days: window.days,
          from: window.from,
          to: window.to,
        },
        visits: fillDailyVisits(window.dates, snapshot.dailyVisits),
        redemptions: {
          deliveredCount: snapshot.deliveredCount,
        },
        reviews: summarizeReviewMetrics({
          periodScoreSum: snapshot.periodScoreSum,
          periodReviewCount: snapshot.periodReviewCount,
          cumulativeScoreSum: snapshot.cumulativeScoreSum,
          cumulativeReviewCount: snapshot.cumulativeReviewCount,
        }),
      };
    },
  };
}

export type MerchantMetricsService = ReturnType<typeof createMerchantMetricsService>;
