import {
  MERCHANT_METRICS_CATALOG,
  MERCHANT_OKR_METRIC_KEYS,
  REDACTION_VERSION,
  type KpiComparison,
  type MerchantAnalyticsCustomersResponse,
  type MerchantAnalyticsDiagnosisResponse,
  type MerchantAnalyticsEffectiveGranularity,
  type MerchantAnalyticsExportQuery,
  type MerchantAnalyticsLoyaltyResponse,
  type MerchantAnalyticsMeta,
  type MerchantAnalyticsOperationsResponse,
  type MerchantAnalyticsOverviewResponse,
  type MerchantAnalyticsQuery,
  type MerchantOkrTargetsResponse,
  type MerchantRfmSegment,
  type UpsertMerchantOkrTargetsRequest,
  type WaitTime,
} from '@cartio/shared';
import type { logger as defaultLogger } from '../../logger.ts';
import { toShortName } from '../../lib/short-name.ts';
import type {
  MerchantAnalyticsFilters,
  MerchantAnalyticsRepository,
} from './merchants-analytics.repository.ts';
import {
  buildCsvReport,
  buildHeatmapGrid,
  classifyCustomerRfm,
  computeDelta,
  computeRatePct,
  detectDailyAnomalies,
  diffCalendarDaysInclusive,
  evaluateOkrs,
  isoWeekStart,
  medianOf,
  resolveAnalyticsWindow,
  roundTo,
  type ResolvedAnalyticsWindow,
  type SavedOkrTarget,
} from './merchants-analytics.rules.ts';
import { MerchantMetricsNotFoundError } from './merchants-metrics.service.ts';

const RFM_ORDER: readonly MerchantRfmSegment[] = ['frequent', 'growing', 'at_risk', 'dormant'];
const WAIT_TIME_ORDER: readonly WaitTime[] = [
  'under_10',
  'from_10_to_20',
  'from_20_to_40',
  'over_40',
];
const MIN_REVIEWS_FOR_CUMULATIVE = 3;

export type MerchantAnalyticsServiceDeps = {
  repository: Pick<
    MerchantAnalyticsRepository,
    | 'getOverviewData'
    | 'getOperationsData'
    | 'getCustomersData'
    | 'getLoyaltyData'
    | 'getDiagnosisData'
    | 'getGoals'
    | 'upsertGoals'
  >;
  now?: () => Date;
  timeZone?: string;
  redactionVersion?: number;
  logger?: Pick<typeof defaultLogger, 'info'>;
};

function extractFilters(query: MerchantAnalyticsQuery): MerchantAnalyticsFilters {
  return {
    method: query.method,
    dayOfWeek: query.dayOfWeek,
    staffId: query.staffId,
    customerSegment: query.customerSegment,
    mealTime: query.mealTime,
    serviceMode: query.serviceMode,
    occasion: query.occasion,
    waitTime: query.waitTime,
    categoryId: query.categoryId,
  };
}

function toPeriodSummary(range: ResolvedAnalyticsWindow['period']) {
  return { from: range.from, to: range.to, days: range.days };
}

function buildMeta(
  query: MerchantAnalyticsQuery,
  window: ResolvedAnalyticsWindow,
  nowInstant: Date,
  timeZone: string,
): MerchantAnalyticsMeta {
  return {
    generatedAt: nowInstant.toISOString(),
    timeZone,
    period: toPeriodSummary(window.period),
    previousPeriod: window.previousPeriod ? toPeriodSummary(window.previousPeriod) : null,
    granularity: window.granularity,
    appliedFilters: {
      preset: query.preset,
      compare: query.compare,
      granularity: query.granularity,
      method: query.method ?? null,
      dayOfWeek: query.dayOfWeek ?? null,
      staffId: query.staffId ?? null,
      customerSegment: query.customerSegment,
      mealTime: query.mealTime ?? null,
      serviceMode: query.serviceMode ?? null,
      occasion: query.occasion ?? null,
      waitTime: query.waitTime ?? null,
      categoryId: query.categoryId ?? null,
    },
  };
}

function bucketForDate(date: string, granularity: MerchantAnalyticsEffectiveGranularity): string {
  if (granularity === 'day') return date;
  if (granularity === 'month') return `${date.slice(0, 7)}-01`;
  return isoWeekStart(date);
}

function aggregateByBucket(
  rows: readonly { date: string; count: number }[],
  granularity: MerchantAnalyticsEffectiveGranularity,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = bucketForDate(row.date, granularity);
    map.set(key, (map.get(key) ?? 0) + row.count);
  }
  return map;
}

function makeKpiComparison(
  metricId: string,
  value: number | null,
  previousValue: number | null,
  decimals = 1,
  sampleSize?: number,
): KpiComparison {
  const { delta, deltaPct } = computeDelta(value, previousValue, decimals);
  return {
    metricId,
    value,
    previousValue,
    delta,
    deltaPct,
    ...(sampleSize !== undefined && { sampleSize }),
  };
}

function formatGoalsResponse(savedTargets: readonly SavedOkrTarget[]): MerchantOkrTargetsResponse {
  const byKey = new Map(savedTargets.map((item) => [item.metricKey, item]));
  return {
    targets: MERCHANT_OKR_METRIC_KEYS.map((metricKey) => {
      const saved = byKey.get(metricKey);
      const def = MERCHANT_METRICS_CATALOG[metricKey];
      return {
        metricKey,
        targetValue: saved?.targetValue ?? def.defaultTarget,
        periodKind: saved?.periodKind ?? 'monthly',
        isCustomTarget: Boolean(saved),
        updatedAt: saved?.updatedAt ? saved.updatedAt.toISOString() : null,
      };
    }),
  };
}

export function createMerchantAnalyticsService({
  repository,
  now = () => new Date(),
  timeZone = 'America/Argentina/Buenos_Aires',
  redactionVersion = REDACTION_VERSION,
  logger,
}: MerchantAnalyticsServiceDeps) {
  async function getOverview(
    merchantId: string,
    query: MerchantAnalyticsQuery,
  ): Promise<MerchantAnalyticsOverviewResponse> {
    const instant = now();
    const window = resolveAnalyticsWindow(query, instant, timeZone);
    const filters = extractFilters(query);

    const raw = await repository.getOverviewData(
      merchantId,
      window.period,
      window.previousPeriod,
      filters,
      timeZone,
      instant,
    );
    if (!raw) throw new MerchantMetricsNotFoundError();

    const cur = raw.current;
    const prev = raw.previous;

    const curReturningPct = computeRatePct(cur.returningCustomers, cur.uniqueCustomers);
    const prevReturningPct = prev
      ? computeRatePct(prev.returningCustomers, prev.uniqueCustomers)
      : null;

    const curAvgScore = cur.reviewCount === 0 ? null : roundTo(cur.scoreSum / cur.reviewCount, 1);
    const prevAvgScore =
      prev && prev.reviewCount > 0 ? roundTo(prev.scoreSum / prev.reviewCount, 1) : null;

    const curWouldReturnPct = computeRatePct(cur.wouldReturnTrue, cur.wouldReturnSample);
    const prevWouldReturnPct = prev
      ? computeRatePct(prev.wouldReturnTrue, prev.wouldReturnSample)
      : null;

    const curReviewConvPct = computeRatePct(cur.reviewedVisits, cur.visitsTotal);
    const prevReviewConvPct = prev ? computeRatePct(prev.reviewedVisits, prev.visitsTotal) : null;

    const curReplyRatePct = computeRatePct(cur.repliedCount, cur.reviewCount);
    const prevReplyRatePct = prev ? computeRatePct(prev.repliedCount, prev.reviewCount) : null;

    const curRedemptionRatePct = computeRatePct(cur.stampsRedeemed, cur.stampsIssued);

    const curVoidedPct = computeRatePct(cur.voidedVisits, cur.totalVisitsIncludingVoided) ?? 0;
    const prevVoidedPct = prev
      ? (computeRatePct(prev.voidedVisits, prev.totalVisitsIncludingVoided) ?? 0)
      : null;

    const curLowRatingPct = computeRatePct(cur.lowRatingCount, cur.reviewCount);
    const prevLowRatingPct = prev ? computeRatePct(prev.lowRatingCount, prev.reviewCount) : null;

    const curExpiredRedPct = computeRatePct(cur.redemptionsExpired, cur.redemptionsRequested);
    const prevExpiredRedPct = prev
      ? computeRatePct(prev.redemptionsExpired, prev.redemptionsRequested)
      : null;

    const isNew = raw.cumulativeReviewCount < MIN_REVIEWS_FOR_CUMULATIVE;
    const cumulativeValue = isNew
      ? null
      : roundTo(raw.cumulativeScoreSum / raw.cumulativeReviewCount, 1);

    // Serie diaria completa para detección robusta de anomalías (mediana + MAD).
    const dailyVisitMap = new Map(cur.dailyVisits.map((r) => [r.date, r.count]));
    const dailyPoints = window.dailyDates.map((date) => ({
      date,
      visits: dailyVisitMap.get(date) ?? 0,
    }));
    const anomalies = detectDailyAnomalies(dailyPoints);

    const curVisitBuckets = aggregateByBucket(cur.dailyVisits, window.granularity);
    const prevVisitBuckets = prev
      ? aggregateByBucket(prev.dailyVisits, window.granularity)
      : new Map<string, number>();
    const curRedemptionBuckets = aggregateByBucket(cur.dailyRedemptions, window.granularity);
    const curReviewBuckets = aggregateByBucket(cur.dailyReviews, window.granularity);

    const anomaliesByBucket = new Map<string, { direction: 'high' | 'low'; zScore: number }>();
    for (const anomaly of anomalies.list) {
      const bucket = bucketForDate(anomaly.date, window.granularity);
      const existing = anomaliesByBucket.get(bucket);
      if (!existing || Math.abs(anomaly.zScore) > Math.abs(existing.zScore)) {
        anomaliesByBucket.set(bucket, {
          direction: anomaly.direction,
          zScore: anomaly.zScore,
        });
      }
    }

    const series = window.buckets.map((b, index) => {
      const prevBucket = window.previousBuckets[index];
      const anomaly = anomaliesByBucket.get(b.bucket);
      return {
        bucket: b.bucket,
        label: b.label,
        visits: curVisitBuckets.get(b.bucket) ?? 0,
        previousVisits: prevBucket ? (prevVisitBuckets.get(prevBucket.bucket) ?? 0) : null,
        redemptions: curRedemptionBuckets.get(b.bucket) ?? 0,
        reviews: curReviewBuckets.get(b.bucket) ?? 0,
        isAnomaly: Boolean(anomaly),
        anomalyDirection: anomaly?.direction ?? null,
        anomalyZScore: anomaly?.zScore ?? null,
      };
    });

    const okrs = evaluateOkrs(
      {
        visits_total: cur.visitsTotal,
        returning_rate_pct: curReturningPct,
        average_score: curAvgScore,
        review_reply_rate_pct: curReplyRatePct,
        redemption_rate_pct: curRedemptionRatePct,
        review_conversion_pct: curReviewConvPct,
      },
      raw.savedTargets,
    );

    return {
      meta: buildMeta(query, window, instant, timeZone),
      kpis: {
        visitsTotal: makeKpiComparison(
          'visits_total',
          cur.visitsTotal,
          prev?.visitsTotal ?? null,
          0,
        ),
        uniqueCustomers: makeKpiComparison(
          'unique_customers',
          cur.uniqueCustomers,
          prev?.uniqueCustomers ?? null,
          0,
        ),
        returningRatePct: makeKpiComparison(
          'returning_rate_pct',
          curReturningPct,
          prevReturningPct,
          1,
          cur.uniqueCustomers,
        ),
        redemptionsDelivered: makeKpiComparison(
          'redemptions_delivered',
          cur.redemptionsDelivered,
          prev?.redemptionsDelivered ?? null,
          0,
        ),
        periodAverageScore: makeKpiComparison(
          'average_score',
          curAvgScore,
          prevAvgScore,
          1,
          cur.reviewCount,
        ),
        cumulativeAverageScore: {
          value: cumulativeValue,
          reviewCount: raw.cumulativeReviewCount,
          isNew,
        },
        wouldReturnRatePct: makeKpiComparison(
          'would_return_rate_pct',
          curWouldReturnPct,
          prevWouldReturnPct,
          1,
          cur.wouldReturnSample,
        ),
        newFavorites: makeKpiComparison(
          'new_favorites',
          cur.newFavorites,
          prev?.newFavorites ?? null,
          0,
        ),
        totalFavorites: raw.totalFavorites,
        reviewConversionPct: makeKpiComparison(
          'review_conversion_pct',
          curReviewConvPct,
          prevReviewConvPct,
          1,
          cur.visitsTotal,
        ),
        reviewReplyRatePct: makeKpiComparison(
          'review_reply_rate_pct',
          curReplyRatePct,
          prevReplyRatePct,
          1,
          cur.reviewCount,
        ),
      },
      okrs,
      guardrails: {
        voidedVisitRatePct: makeKpiComparison(
          'voided_visit_rate_pct',
          curVoidedPct,
          prevVoidedPct,
          1,
          cur.totalVisitsIncludingVoided,
        ),
        lowRatingRatePct: makeKpiComparison(
          'low_rating_rate_pct',
          curLowRatingPct,
          prevLowRatingPct,
          1,
          cur.reviewCount,
        ),
        expiredRedemptionRatePct: makeKpiComparison(
          'expired_redemption_rate_pct',
          curExpiredRedPct,
          prevExpiredRedPct,
          1,
          cur.redemptionsRequested,
        ),
        stampsExpiring30d: raw.stampsExpiring30d,
      },
      series,
      anomalies: anomalies.list,
    };
  }

  async function getOperations(
    merchantId: string,
    query: MerchantAnalyticsQuery,
  ): Promise<MerchantAnalyticsOperationsResponse> {
    const instant = now();
    const window = resolveAnalyticsWindow(query, instant, timeZone);
    const raw = await repository.getOperationsData(
      merchantId,
      window.period,
      extractFilters(query),
      timeZone,
    );
    if (!raw) throw new MerchantMetricsNotFoundError();

    const heatmap = buildHeatmapGrid(raw.openingHours, raw.heatmapCounts);
    const dayTotals = Array.from({ length: 7 }, () => 0);
    for (const cell of heatmap) {
      dayTotals[cell.dayOfWeek] = (dayTotals[cell.dayOfWeek] ?? 0) + cell.visits;
    }
    const totalVisits = dayTotals.reduce((sum, count) => sum + count, 0);
    const byDayOfWeek = dayTotals.map((visits, dayOfWeek) => ({
      dayOfWeek,
      visits,
      sharePct: totalVisits > 0 ? roundTo((visits / totalVisits) * 100, 1) : 0,
    }));

    const peakSlots = heatmap
      .filter((c) => c.visits > 0)
      .toSorted((a, b) => b.visits - a.visits || a.dayOfWeek - b.dayOfWeek || a.hour - b.hour)
      .slice(0, 5)
      .map(({ dayOfWeek, hour, visits }) => ({ dayOfWeek, hour, visits }));

    const idleOpenSlots = heatmap
      .filter((c) => c.isOpen)
      .toSorted((a, b) => a.visits - b.visits || a.dayOfWeek - b.dayOfWeek || a.hour - b.hour)
      .slice(0, 5)
      .map(({ dayOfWeek, hour, visits }) => ({ dayOfWeek, hour, visits }));

    const byMethod = { customerShows: 0, customerScans: 0 };
    for (const row of raw.methodCounts) {
      if (row.method === 'customer_shows') byMethod.customerShows = row.count;
      else if (row.method === 'customer_scans') byMethod.customerScans = row.count;
    }

    const staffMap = new Map<
      string,
      {
        staffId: string;
        staffShortName: string;
        visitsConfirmed: number;
        redemptionsDelivered: number;
      }
    >();
    for (const row of raw.staffVisits) {
      staffMap.set(row.staff_id, {
        staffId: row.staff_id,
        staffShortName: toShortName(row.staff_name, row.deactivated_at),
        visitsConfirmed: row.visits_confirmed,
        redemptionsDelivered: 0,
      });
    }
    for (const row of raw.staffRedemptions) {
      const existing = staffMap.get(row.staff_id);
      if (existing) {
        existing.redemptionsDelivered = row.redemptions_delivered;
      } else {
        staffMap.set(row.staff_id, {
          staffId: row.staff_id,
          staffShortName: toShortName(row.staff_name, row.deactivated_at),
          visitsConfirmed: 0,
          redemptionsDelivered: row.redemptions_delivered,
        });
      }
    }
    const byStaff = [...staffMap.values()].toSorted(
      (a, b) =>
        b.visitsConfirmed + b.redemptionsDelivered - (a.visitsConfirmed + a.redemptionsDelivered),
    );

    const voidedRatePct =
      raw.voidedTotalAll > 0 ? roundTo((raw.voidedCount / raw.voidedTotalAll) * 100, 1) : 0;

    return {
      meta: buildMeta(query, window, instant, timeZone),
      heatmap,
      byDayOfWeek,
      peakSlots,
      idleOpenSlots,
      byMethod,
      byStaff,
      voidedSummary: {
        voidedCount: raw.voidedCount,
        voidedRatePct,
        topReasons: raw.voidReasons,
      },
    };
  }

  async function getCustomers(
    merchantId: string,
    query: MerchantAnalyticsQuery,
  ): Promise<MerchantAnalyticsCustomersResponse> {
    const instant = now();
    const window = resolveAnalyticsWindow(query, instant, timeZone);
    const raw = await repository.getCustomersData(
      merchantId,
      window.period,
      extractFilters(query),
      timeZone,
      instant,
    );
    if (!raw) throw new MerchantMetricsNotFoundError();

    const uniqueCustomers = raw.periodCustomers.length;
    const newCustomers = raw.periodCustomers.filter((c) => c.is_new).length;
    const returningCustomers = uniqueCustomers - newCustomers;
    const returningRatePct = computeRatePct(returningCustomers, uniqueCustomers);

    const visitCounts = raw.periodCustomers
      .map((c) => c.visits_in_period)
      .toSorted((a, b) => a - b);
    const totalPeriodVisits = visitCounts.reduce((sum, count) => sum + count, 0);
    const avgVisitsPerCustomer =
      uniqueCustomers > 0 ? roundTo(totalPeriodVisits / uniqueCustomers, 2) : null;
    const medianVisitsPerCustomer = uniqueCustomers > 0 ? roundTo(medianOf(visitCounts), 1) : null;

    const rfmCounts = new Map<MerchantRfmSegment, number>(RFM_ORDER.map((seg) => [seg, 0]));
    for (const row of raw.rfmPool) {
      const recencyDays = Math.max(
        0,
        diffCalendarDaysInclusive(row.last_visit_date, window.period.to) - 1,
      );
      const segment = classifyCustomerRfm({ recencyDays, totalVisits: row.total_visits });
      rfmCounts.set(segment, (rfmCounts.get(segment) ?? 0) + 1);
    }
    const rfmTotal = raw.rfmPool.length;
    const rfmSegments = RFM_ORDER.map((segment) => {
      const count = rfmCounts.get(segment) ?? 0;
      return {
        segment,
        count,
        sharePct: rfmTotal > 0 ? roundTo((count / rfmTotal) * 100, 1) : 0,
      };
    });

    const cohortMap = new Map<
      string,
      {
        cohortMonth: string;
        cohortSize: number;
        retention: { monthOffset: number; retainedCustomers: number; retentionPct: number }[];
      }
    >();
    for (const row of raw.cohorts) {
      let cohort = cohortMap.get(row.cohort_month);
      if (!cohort) {
        cohort = { cohortMonth: row.cohort_month, cohortSize: 0, retention: [] };
        cohortMap.set(row.cohort_month, cohort);
      }
      if (row.month_offset === 0) cohort.cohortSize = row.retained_customers;
      const cohortSize = cohort.cohortSize || row.retained_customers;
      cohort.retention.push({
        monthOffset: row.month_offset,
        retainedCustomers: row.retained_customers,
        retentionPct: cohortSize > 0 ? roundTo((row.retained_customers / cohortSize) * 100, 1) : 0,
      });
    }

    // Alias anónimo determinista por ranking (sin nombre, email ni customerId).
    const topCustomers = raw.topCustomers.map((row, index) => {
      const rank = index + 1;
      const recencyDays = Math.max(
        0,
        diffCalendarDaysInclusive(row.last_visit_date, window.period.to) - 1,
      );
      return {
        rank,
        anonymousLabel: `Cliente #${rank}`,
        visitsInPeriod: row.visits_in_period,
        totalVisits: row.total_visits,
        redemptionsDelivered: row.redemptions_delivered,
        activeStamps: row.active_stamps,
        avgSpendCents: row.avg_spend_cents,
        lastVisitDate: row.last_visit_date,
        segment: classifyCustomerRfm({ recencyDays, totalVisits: row.total_visits }),
      };
    });

    return {
      meta: buildMeta(query, window, instant, timeZone),
      summary: {
        uniqueCustomers,
        newCustomers,
        returningCustomers,
        returningRatePct,
        avgVisitsPerCustomer,
        medianVisitsPerCustomer,
      },
      rfmSegments,
      cohorts: [...cohortMap.values()],
      topCustomers,
    };
  }

  async function getLoyalty(
    merchantId: string,
    query: MerchantAnalyticsQuery,
  ): Promise<MerchantAnalyticsLoyaltyResponse> {
    const instant = now();
    const window = resolveAnalyticsWindow(query, instant, timeZone);
    const raw = await repository.getLoyaltyData(
      merchantId,
      window.period,
      extractFilters(query),
      timeZone,
      instant,
    );
    if (!raw) throw new MerchantMetricsNotFoundError();

    const s = raw.stamps;
    const issued = s?.issued_in_period ?? 0;
    const redeemed = s?.redeemed_in_period ?? 0;
    const expired = s?.expired_in_period ?? 0;
    const voided = s?.voided_in_period ?? 0;

    const f = raw.funnel;
    const requested = f?.requested ?? 0;
    const delivered = f?.delivered ?? 0;
    const redExpired = f?.expired ?? 0;
    const cancelled = f?.cancelled ?? 0;

    return {
      meta: buildMeta(query, window, instant, timeZone),
      program: {
        expirationDays: raw.expirationDays,
      },
      stamps: {
        issuedInPeriod: issued,
        redeemedInPeriod: redeemed,
        expiredInPeriod: expired,
        voidedInPeriod: voided,
        redemptionRatePct: computeRatePct(redeemed, issued),
        expirationRatePct: computeRatePct(expired, issued),
        activeBalance: s?.active_balance ?? 0,
        expiringIn30d: s?.expiring_in_30d ?? 0,
      },
      redemptionFunnel: {
        requested,
        delivered,
        expired: redExpired,
        cancelled,
        deliveryRatePct: computeRatePct(delivered, requested),
        expirationRatePct: computeRatePct(redExpired, requested),
        medianDeliveryMinutes:
          f?.median_delivery_minutes !== null && f?.median_delivery_minutes !== undefined
            ? roundTo(f.median_delivery_minutes, 1)
            : null,
      },
      rewardsRanking: raw.rewards.map((r) => ({
        rewardId: r.reward_id,
        rewardName: r.reward_name,
        menuItemName: r.menu_item_name,
        stampCost: r.stamp_cost,
        active: r.active,
        deliveredCount: r.delivered_count,
        estimatedMenuValueCents: r.delivered_count * r.price_cents,
      })),
    };
  }

  async function getDiagnosis(
    merchantId: string,
    query: MerchantAnalyticsQuery,
  ): Promise<MerchantAnalyticsDiagnosisResponse> {
    const instant = now();
    const window = resolveAnalyticsWindow(query, instant, timeZone);
    const raw = await repository.getDiagnosisData(
      merchantId,
      window.period,
      extractFilters(query),
      timeZone,
      redactionVersion,
    );
    if (!raw) throw new MerchantMetricsNotFoundError();

    const summary = raw.summary;
    const reviewCount = summary?.review_count ?? 0;
    const wouldReturnSampleSize = summary?.would_return_sample ?? 0;

    const scoreMap = new Map(raw.scoreDistribution.map((r) => [r.score, r.count]));
    const scoreDistribution = [5, 4, 3, 2, 1].map((score) => {
      const count = scoreMap.get(score) ?? 0;
      return {
        score,
        count,
        sharePct: reviewCount > 0 ? roundTo((count / reviewCount) * 100, 1) : 0,
      };
    });

    const roundNullable = (val: number | null | undefined) =>
      val === null || val === undefined ? null : roundTo(val, 1);

    const aspects = [
      {
        aspect: 'food' as const,
        average: roundNullable(summary?.food_avg),
        count: summary?.food_count ?? 0,
      },
      {
        aspect: 'service' as const,
        average: roundNullable(summary?.service_avg),
        count: summary?.service_count ?? 0,
      },
      {
        aspect: 'ambience' as const,
        average: roundNullable(summary?.ambience_avg),
        count: summary?.ambience_count ?? 0,
      },
      {
        aspect: 'cleanliness' as const,
        average: roundNullable(summary?.cleanliness_avg),
        count: summary?.cleanliness_count ?? 0,
      },
      {
        aspect: 'value_for_money' as const,
        average: roundNullable(summary?.value_avg),
        count: summary?.value_count ?? 0,
      },
    ];

    const waitMap = new Map(raw.waitTimeImpact.map((r) => [r.wait_time, r]));
    const waitTimeImpact = WAIT_TIME_ORDER.flatMap((wt) => {
      const row = waitMap.get(wt);
      if (!row) return [];
      return [
        {
          waitTime: wt,
          count: row.count,
          avgOverall: roundNullable(row.avg_overall),
          wouldReturnRatePct: computeRatePct(row.would_return_true, row.would_return_sample),
        },
      ];
    });

    const toBreakdown = (
      rows: readonly { key: string; count: number; avg_overall: number | null }[],
    ) => {
      const total = rows.reduce((sum, r) => sum + r.count, 0);
      return rows.map((r) => ({
        key: r.key,
        count: r.count,
        sharePct: total > 0 ? roundTo((r.count / total) * 100, 1) : 0,
        avgOverall: roundNullable(r.avg_overall),
      }));
    };

    const menuItems = raw.menuItems.map((d) => ({
      menuItemId: d.menu_item_id,
      name: d.name,
      categoryName: d.category_name,
      reviewCount: d.review_count,
      avgScore: roundTo(d.avg_score, 1),
      recommendRatePct: roundTo((d.recommend_count / d.review_count) * 100, 1),
      isArchived: d.is_archived,
    }));

    const topMenuItems = menuItems
      .toSorted((a, b) => b.avgScore - a.avgScore || b.reviewCount - a.reviewCount)
      .slice(0, 10);

    const alertMenuItems = menuItems
      .filter((d) => d.avgScore <= 3.5 || d.recommendRatePct < 60)
      .toSorted((a, b) => a.avgScore - b.avgScore || b.reviewCount - a.reviewCount)
      .slice(0, 10);

    const replies = raw.ownerReplies;
    const publishedReviews = replies?.published_reviews ?? 0;
    const repliedCount = replies?.replied_count ?? 0;

    return {
      meta: buildMeta(query, window, instant, timeZone),
      reviewCount,
      overallAverage: roundNullable(summary?.overall_avg),
      wouldReturnRatePct: computeRatePct(summary?.would_return_true ?? 0, wouldReturnSampleSize),
      wouldReturnSampleSize,
      scoreDistribution,
      aspects,
      waitTimeImpact,
      byMealTime: toBreakdown(raw.byMealTime),
      byServiceMode: toBreakdown(raw.byServiceMode),
      byOccasion: toBreakdown(raw.byOccasion),
      spendDistribution: {
        sampleSize: raw.spendDistribution?.sample_size ?? 0,
        medianCents: raw.spendDistribution?.median_cents ?? null,
        p25Cents: raw.spendDistribution?.p25_cents ?? null,
        p75Cents: raw.spendDistribution?.p75_cents ?? null,
        avgCents: raw.spendDistribution?.avg_cents ?? null,
      },
      topTags: raw.topTags.map((t) => ({
        tag: t.tag,
        count: t.count,
        avgOverall: roundNullable(t.avg_overall),
      })),
      topMenuItems,
      alertMenuItems,
      customMenuItemMentions: raw.customMenuItemMentions.map((c) => ({
        nameRedacted: c.name_redacted,
        count: c.count,
        avgScore: roundTo(c.avg_score, 1),
      })),
      ownerReplies: {
        publishedReviews,
        repliedCount,
        unansweredCount: Math.max(0, publishedReviews - repliedCount),
        replyRatePct: computeRatePct(repliedCount, publishedReviews),
        medianReplyHours: roundNullable(replies?.median_reply_hours),
      },
    };
  }

  async function getGoals(merchantId: string): Promise<MerchantOkrTargetsResponse> {
    const saved = await repository.getGoals(merchantId);
    if (!saved) throw new MerchantMetricsNotFoundError();
    return formatGoalsResponse(saved);
  }

  async function upsertGoals(
    merchantId: string,
    userId: string,
    input: UpsertMerchantOkrTargetsRequest,
  ): Promise<MerchantOkrTargetsResponse> {
    const saved = await repository.upsertGoals(merchantId, userId, input.targets);
    if (!saved) throw new MerchantMetricsNotFoundError();
    return formatGoalsResponse(saved);
  }

  async function exportReport(merchantId: string, query: MerchantAnalyticsExportQuery) {
    const { section, format } = query;

    let meta: MerchantAnalyticsMeta;
    let data:
      | MerchantAnalyticsOverviewResponse
      | MerchantAnalyticsOperationsResponse
      | MerchantAnalyticsCustomersResponse
      | MerchantAnalyticsLoyaltyResponse
      | MerchantAnalyticsDiagnosisResponse;
    let headers: string[];
    let rows: (string | number | boolean | null)[][];

    switch (section) {
      case 'overview': {
        const ov = await getOverview(merchantId, query);
        meta = ov.meta;
        data = ov;
        headers = [
          'Fecha / Bucket',
          'Etiqueta',
          'Visitas',
          'Visitas período anterior',
          'Canjes entregados',
          'Reseñas',
          'Día atípico',
          'Dirección anomalía',
          'Z-score',
        ];
        rows = ov.series.map((s) => [
          s.bucket,
          s.label,
          s.visits,
          s.previousVisits,
          s.redemptions,
          s.reviews,
          s.isAnomaly ? 'Sí' : 'No',
          s.anomalyDirection,
          s.anomalyZScore,
        ]);
        break;
      }
      case 'operations': {
        const op = await getOperations(merchantId, query);
        meta = op.meta;
        data = op;
        headers = ['Día (0=Dom..6=Sáb)', 'Hora', 'Visitas', 'Franja abierta'];
        rows = op.heatmap.map((h) => [
          h.dayOfWeek,
          `${String(h.hour).padStart(2, '0')}:00`,
          h.visits,
          h.isOpen ? 'Sí' : 'No',
        ]);
        break;
      }
      case 'customers': {
        const cu = await getCustomers(merchantId, query);
        meta = cu.meta;
        data = cu;
        headers = [
          'Posición',
          'Cliente (anónimo)',
          'Visitas en período',
          'Visitas históricas',
          'Canjes entregados',
          'Sellos vigentes',
          'Gasto promedio ARS',
          'Última visita',
          'Segmento RFM',
        ];
        rows = cu.topCustomers.map((c) => [
          c.rank,
          c.anonymousLabel,
          c.visitsInPeriod,
          c.totalVisits,
          c.redemptionsDelivered,
          c.activeStamps,
          c.avgSpendCents !== null ? roundTo(c.avgSpendCents / 100, 2) : null,
          c.lastVisitDate,
          c.segment,
        ]);
        break;
      }
      case 'loyalty': {
        const lo = await getLoyalty(merchantId, query);
        meta = lo.meta;
        data = lo;
        headers = [
          'Recompensa',
          'Producto del menú',
          'Costo en sellos',
          'Activa',
          'Canjes entregados',
          'Valor estimado en menú ARS',
        ];
        rows = lo.rewardsRanking.map((r) => [
          r.rewardName,
          r.menuItemName,
          r.stampCost,
          r.active ? 'Sí' : 'No',
          r.deliveredCount,
          roundTo(r.estimatedMenuValueCents / 100, 2),
        ]);
        break;
      }
      case 'diagnosis': {
        const di = await getDiagnosis(merchantId, query);
        meta = di.meta;
        data = di;
        headers = [
          'Producto',
          'Categoría',
          'Menciones',
          'Puntaje promedio',
          '% Recomienda',
          'Archivado',
        ];
        rows = di.topMenuItems.map((d) => [
          d.name,
          d.categoryName,
          d.reviewCount,
          d.avgScore,
          d.recommendRatePct,
          d.isArchived ? 'Sí' : 'No',
        ]);
        break;
      }
    }

    const { period, generatedAt } = meta;
    const filenameBase = `cartio-metricas-${section}-${period.from}-${period.to}`;

    logger?.info(
      {
        event: 'merchant.analytics_exported',
        merchantId,
        section,
        format,
        days: period.days,
      },
      'Informe analítico del comercio exportado',
    );

    if (format === 'json') {
      return {
        contentType: 'application/json; charset=utf-8',
        filename: `${filenameBase}.json`,
        body: JSON.stringify(
          {
            section,
            catalog: MERCHANT_METRICS_CATALOG,
            data,
          },
          null,
          2,
        ),
      };
    }

    const baseMeta: [string, string][] = [
      ['Cartio - Sección', section],
      ['Período', `${period.from} a ${period.to} (${period.days} días)`],
      ['Zona horaria', meta.timeZone],
      ['Generado', generatedAt],
    ];

    return {
      contentType: 'text/csv; charset=utf-8',
      filename: `${filenameBase}.csv`,
      body: buildCsvReport({ metadata: baseMeta, headers, rows }),
    };
  }

  return {
    getOverview,
    getOperations,
    getCustomers,
    getLoyalty,
    getDiagnosis,
    getGoals,
    upsertGoals,
    exportReport,
  };
}

export type MerchantAnalyticsService = ReturnType<typeof createMerchantAnalyticsService>;
