import { z } from 'zod';
import { merchantOkrMetricKeySchema } from './merchant-metrics-catalog.ts';
import {
  mealTimeSchema,
  occasionSchema,
  reviewTagSchema,
  serviceModeSchema,
  waitTimeSchema,
} from './reviews.ts';

export const businessDateSchema = z.iso.date();

export const merchantMetricsParamsSchema = z.strictObject({
  merchantId: z.uuid(),
});

export const merchantMetricsDaySchema = z.strictObject({
  date: businessDateSchema,
  count: z.int().nonnegative(),
});

// Métricas de los últimos 30 días en hora de Argentina (HU-19, RN-14, RN-40).
export const merchantMetricsResponseSchema = z.strictObject({
  period: z.strictObject({
    days: z.literal(30),
    from: businessDateSchema,
    to: businessDateSchema,
  }),
  visits: z
    .strictObject({
      total: z.int().nonnegative(),
      byDay: z.array(merchantMetricsDaySchema).length(30),
    })
    .refine(
      ({ total, byDay }) => total === byDay.reduce((sum, day) => sum + day.count, 0),
      'El total de visitas tiene que coincidir con la suma diaria',
    ),
  redemptions: z.strictObject({
    deliveredCount: z.int().nonnegative(),
  }),
  reviews: z
    .strictObject({
      periodAverageScore: z.number().min(1).max(5).nullable(),
      periodReviewCount: z.int().nonnegative(),
      cumulativeAverageScore: z.number().min(1).max(5).nullable(),
      cumulativeReviewCount: z.int().nonnegative(),
      isNew: z.boolean(),
    })
    .refine(
      ({ periodReviewCount, periodAverageScore }) =>
        periodReviewCount === 0 ? periodAverageScore === null : periodAverageScore !== null,
      'El promedio del período tiene que coincidir con la cantidad de reseñas del período',
    )
    .refine(
      ({ isNew, cumulativeReviewCount, cumulativeAverageScore }) =>
        isNew
          ? cumulativeReviewCount < 3 && cumulativeAverageScore === null
          : cumulativeReviewCount >= 3 && cumulativeAverageScore !== null,
      'La Puntuación acumulada y la marca Nuevo tienen que coincidir con la cantidad de reseñas',
    ),
});

export type MerchantMetricsParams = z.infer<typeof merchantMetricsParamsSchema>;
export type MerchantMetricsDay = z.infer<typeof merchantMetricsDaySchema>;
export type MerchantMetricsResponse = z.infer<typeof merchantMetricsResponseSchema>;

// --- Analítica ampliada del comercio (100 % OLTP) ---

export const ANALYTICS_MAX_RANGE_DAYS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

export const visitMethodSchema = z.enum(['customer_shows', 'customer_scans']);
export const merchantAnalyticsPresetSchema = z.enum([
  '7d',
  '30d',
  '90d',
  '180d',
  '365d',
  'this_month',
  'last_month',
  'custom',
]);
export const merchantAnalyticsCompareSchema = z.enum(['previous_period', 'none']);
export const merchantAnalyticsGranularitySchema = z.enum(['auto', 'day', 'week', 'month']);
export const merchantAnalyticsEffectiveGranularitySchema = z.enum(['day', 'week', 'month']);
export const merchantAnalyticsCustomerSegmentSchema = z.enum(['all', 'new', 'returning']);
export const merchantRfmSegmentSchema = z.enum(['frequent', 'growing', 'at_risk', 'dormant']);
export const merchantOkrPeriodKindSchema = z.enum(['monthly', 'quarterly']);
export const merchantOkrStatusSchema = z.enum(['achieved', 'on_track', 'at_risk', 'no_data']);
export const merchantAnalyticsExportFormatSchema = z.enum(['csv', 'json']);
export const merchantAnalyticsExportSectionSchema = z.enum([
  'overview',
  'operations',
  'customers',
  'loyalty',
  'diagnosis',
]);

export const merchantAnalyticsFilterFields = {
  preset: merchantAnalyticsPresetSchema.default('30d'),
  from: businessDateSchema.optional(),
  to: businessDateSchema.optional(),
  compare: merchantAnalyticsCompareSchema.default('previous_period'),
  granularity: merchantAnalyticsGranularitySchema.default('auto'),
  method: visitMethodSchema.optional(),
  dayOfWeek: z.coerce.number().int().min(0).max(6).optional(),
  staffId: z.uuid().optional(),
  customerSegment: merchantAnalyticsCustomerSegmentSchema.default('all'),
  mealTime: mealTimeSchema.optional(),
  serviceMode: serviceModeSchema.optional(),
  occasion: occasionSchema.optional(),
  waitTime: waitTimeSchema.optional(),
  categoryId: z.uuid().optional(),
};

function hasValidAnalyticsRange(input: {
  preset: z.infer<typeof merchantAnalyticsPresetSchema>;
  from?: string | undefined;
  to?: string | undefined;
}): { ok: true } | { ok: false; path: ('from' | 'to')[]; message: string } {
  if (input.preset === 'custom' && (!input.from || !input.to)) {
    return {
      ok: false,
      path: !input.from ? ['from'] : ['to'],
      message: 'Indicá fecha desde y hasta para el período personalizado',
    };
  }
  if ((input.from && !input.to) || (!input.from && input.to)) {
    return {
      ok: false,
      path: !input.from ? ['from'] : ['to'],
      message: 'Indicá ambas fechas del rango',
    };
  }
  if (input.from && input.to) {
    if (input.from > input.to) {
      return {
        ok: false,
        path: ['from'],
        message: 'La fecha desde no puede ser posterior a la fecha hasta',
      };
    }
    const days = Math.round((Date.parse(input.to) - Date.parse(input.from)) / DAY_MS) + 1;
    if (days > ANALYTICS_MAX_RANGE_DAYS) {
      return {
        ok: false,
        path: ['to'],
        message: `El período no puede superar los ${ANALYTICS_MAX_RANGE_DAYS} días`,
      };
    }
  }
  return { ok: true };
}

function validateAnalyticsRange(
  input: {
    preset: z.infer<typeof merchantAnalyticsPresetSchema>;
    from?: string | undefined;
    to?: string | undefined;
  },
  ctx: z.RefinementCtx,
) {
  const check = hasValidAnalyticsRange(input);
  if (!check.ok) {
    ctx.addIssue({
      code: 'custom',
      path: check.path,
      message: check.message,
    });
  }
}

export const merchantAnalyticsQuerySchema = z
  .strictObject(merchantAnalyticsFilterFields)
  .superRefine(validateAnalyticsRange);

export const merchantAnalyticsExportQuerySchema = z
  .strictObject({
    ...merchantAnalyticsFilterFields,
    format: merchantAnalyticsExportFormatSchema.default('csv'),
    section: merchantAnalyticsExportSectionSchema.default('overview'),
  })
  .superRefine(validateAnalyticsRange);

export const merchantAnalyticsAppliedFiltersSchema = z.strictObject({
  preset: merchantAnalyticsPresetSchema,
  compare: merchantAnalyticsCompareSchema,
  granularity: merchantAnalyticsGranularitySchema,
  method: visitMethodSchema.nullable(),
  dayOfWeek: z.int().min(0).max(6).nullable(),
  staffId: z.uuid().nullable(),
  customerSegment: merchantAnalyticsCustomerSegmentSchema,
  mealTime: mealTimeSchema.nullable(),
  serviceMode: serviceModeSchema.nullable(),
  occasion: occasionSchema.nullable(),
  waitTime: waitTimeSchema.nullable(),
  categoryId: z.uuid().nullable(),
});

export const merchantAnalyticsPeriodRangeSchema = z.strictObject({
  from: businessDateSchema,
  to: businessDateSchema,
  days: z.int().min(1).max(ANALYTICS_MAX_RANGE_DAYS),
});

export const merchantAnalyticsMetaSchema = z.strictObject({
  generatedAt: z.iso.datetime(),
  timeZone: z.string().min(1),
  period: merchantAnalyticsPeriodRangeSchema,
  previousPeriod: merchantAnalyticsPeriodRangeSchema.nullable(),
  granularity: merchantAnalyticsEffectiveGranularitySchema,
  appliedFilters: merchantAnalyticsAppliedFiltersSchema,
});

export const kpiComparisonSchema = z.strictObject({
  metricId: z.string().min(1),
  value: z.number().nullable(),
  previousValue: z.number().nullable(),
  delta: z.number().nullable(),
  deltaPct: z.number().nullable(),
  sampleSize: z.int().nonnegative().optional(),
});

export const okrProgressSchema = z.strictObject({
  metricKey: merchantOkrMetricKeySchema,
  objective: z.string().min(1),
  label: z.string().min(1),
  currentValue: z.number().nullable(),
  targetValue: z.number().positive(),
  periodKind: merchantOkrPeriodKindSchema,
  progressPct: z.number().nonnegative().nullable(),
  status: merchantOkrStatusSchema,
  isCustomTarget: z.boolean(),
});

export const analyticsTimeSeriesPointSchema = z.strictObject({
  bucket: businessDateSchema,
  label: z.string().min(1),
  visits: z.int().nonnegative(),
  previousVisits: z.int().nonnegative().nullable(),
  redemptions: z.int().nonnegative(),
  reviews: z.int().nonnegative(),
  isAnomaly: z.boolean(),
  anomalyDirection: z.enum(['high', 'low']).nullable(),
  anomalyZScore: z.number().nullable(),
});

export const analyticsAnomalySchema = z.strictObject({
  date: businessDateSchema,
  visits: z.int().nonnegative(),
  expectedMedian: z.number().nonnegative(),
  zScore: z.number(),
  direction: z.enum(['high', 'low']),
  deviationPct: z.number().nullable(),
});

export const merchantAnalyticsOverviewResponseSchema = z.strictObject({
  meta: merchantAnalyticsMetaSchema,
  kpis: z.strictObject({
    visitsTotal: kpiComparisonSchema,
    uniqueCustomers: kpiComparisonSchema,
    returningRatePct: kpiComparisonSchema,
    redemptionsDelivered: kpiComparisonSchema,
    periodAverageScore: kpiComparisonSchema,
    cumulativeAverageScore: z.strictObject({
      value: z.number().min(1).max(5).nullable(),
      reviewCount: z.int().nonnegative(),
      isNew: z.boolean(),
    }),
    wouldReturnRatePct: kpiComparisonSchema,
    newFavorites: kpiComparisonSchema,
    totalFavorites: z.int().nonnegative(),
    reviewConversionPct: kpiComparisonSchema,
    reviewReplyRatePct: kpiComparisonSchema,
  }),
  okrs: z.array(okrProgressSchema),
  guardrails: z.strictObject({
    voidedVisitRatePct: kpiComparisonSchema,
    lowRatingRatePct: kpiComparisonSchema,
    expiredRedemptionRatePct: kpiComparisonSchema,
    stampsExpiring30d: z.int().nonnegative(),
  }),
  series: z.array(analyticsTimeSeriesPointSchema),
  anomalies: z.array(analyticsAnomalySchema),
});

export const analyticsHeatmapCellSchema = z.strictObject({
  dayOfWeek: z.int().min(0).max(6),
  hour: z.int().min(0).max(23),
  visits: z.int().nonnegative(),
  isOpen: z.boolean(),
});

export const analyticsDayOfWeekItemSchema = z.strictObject({
  dayOfWeek: z.int().min(0).max(6),
  visits: z.int().nonnegative(),
  sharePct: z.number().min(0).max(100),
});

export const analyticsHourSlotSchema = z.strictObject({
  dayOfWeek: z.int().min(0).max(6),
  hour: z.int().min(0).max(23),
  visits: z.int().nonnegative(),
});

export const analyticsStaffPerformanceSchema = z.strictObject({
  staffId: z.uuid(),
  staffShortName: z.string().min(1),
  visitsConfirmed: z.int().nonnegative(),
  redemptionsDelivered: z.int().nonnegative(),
});

export const merchantAnalyticsOperationsResponseSchema = z.strictObject({
  meta: merchantAnalyticsMetaSchema,
  heatmap: z.array(analyticsHeatmapCellSchema),
  byDayOfWeek: z.array(analyticsDayOfWeekItemSchema).length(7),
  peakSlots: z.array(analyticsHourSlotSchema),
  idleOpenSlots: z.array(analyticsHourSlotSchema),
  byMethod: z.strictObject({
    customerShows: z.int().nonnegative(),
    customerScans: z.int().nonnegative(),
  }),
  byStaff: z.array(analyticsStaffPerformanceSchema),
  voidedSummary: z.strictObject({
    voidedCount: z.int().nonnegative(),
    voidedRatePct: z.number().min(0).max(100),
    topReasons: z.array(
      z.strictObject({
        reason: z.string().min(1),
        count: z.int().positive(),
      }),
    ),
  }),
});

export const analyticsRfmSegmentItemSchema = z.strictObject({
  segment: merchantRfmSegmentSchema,
  count: z.int().nonnegative(),
  sharePct: z.number().min(0).max(100),
});

export const analyticsCohortRowSchema = z.strictObject({
  cohortMonth: z.string().regex(/^\d{4}-\d{2}$/),
  cohortSize: z.int().nonnegative(),
  retention: z.array(
    z.strictObject({
      monthOffset: z.int().min(0).max(11),
      retainedCustomers: z.int().nonnegative(),
      retentionPct: z.number().min(0).max(100),
    }),
  ),
});

// Privacidad estricta: nunca incluye nombre, email ni customerId del cliente.
export const analyticsTopCustomerSchema = z.strictObject({
  rank: z.int().min(1),
  anonymousLabel: z.string().min(1),
  visitsInPeriod: z.int().nonnegative(),
  totalVisits: z.int().nonnegative(),
  redemptionsDelivered: z.int().nonnegative(),
  activeStamps: z.int().nonnegative(),
  avgSpendCents: z.int().nonnegative().nullable(),
  lastVisitDate: businessDateSchema,
  segment: merchantRfmSegmentSchema,
});

export const merchantAnalyticsCustomersResponseSchema = z.strictObject({
  meta: merchantAnalyticsMetaSchema,
  summary: z.strictObject({
    uniqueCustomers: z.int().nonnegative(),
    newCustomers: z.int().nonnegative(),
    returningCustomers: z.int().nonnegative(),
    returningRatePct: z.number().min(0).max(100).nullable(),
    avgVisitsPerCustomer: z.number().nonnegative().nullable(),
    medianVisitsPerCustomer: z.number().nonnegative().nullable(),
  }),
  rfmSegments: z.array(analyticsRfmSegmentItemSchema),
  cohorts: z.array(analyticsCohortRowSchema),
  topCustomers: z.array(analyticsTopCustomerSchema),
});

export const analyticsRewardRankingItemSchema = z.strictObject({
  rewardId: z.uuid(),
  rewardName: z.string().min(1),
  menuItemName: z.string().min(1),
  stampCost: z.int().min(1).max(50),
  active: z.boolean(),
  deliveredCount: z.int().nonnegative(),
  estimatedMenuValueCents: z.int().nonnegative(),
});

export const merchantAnalyticsLoyaltyResponseSchema = z.strictObject({
  meta: merchantAnalyticsMetaSchema,
  program: z.strictObject({
    expirationDays: z.int().min(30).max(365),
  }),
  stamps: z.strictObject({
    issuedInPeriod: z.int().nonnegative(),
    redeemedInPeriod: z.int().nonnegative(),
    expiredInPeriod: z.int().nonnegative(),
    voidedInPeriod: z.int().nonnegative(),
    redemptionRatePct: z.number().min(0).nullable(),
    expirationRatePct: z.number().min(0).nullable(),
    activeBalance: z.int().nonnegative(),
    expiringIn30d: z.int().nonnegative(),
  }),
  redemptionFunnel: z.strictObject({
    requested: z.int().nonnegative(),
    delivered: z.int().nonnegative(),
    expired: z.int().nonnegative(),
    cancelled: z.int().nonnegative(),
    deliveryRatePct: z.number().min(0).max(100).nullable(),
    expirationRatePct: z.number().min(0).max(100).nullable(),
    medianDeliveryMinutes: z.number().nonnegative().nullable(),
  }),
  rewardsRanking: z.array(analyticsRewardRankingItemSchema),
});

export const analyticsAspectKeySchema = z.enum([
  'food',
  'service',
  'ambience',
  'cleanliness',
  'value_for_money',
]);

export const analyticsDimensionBreakdownSchema = z.strictObject({
  key: z.string().min(1),
  count: z.int().nonnegative(),
  sharePct: z.number().min(0).max(100),
  avgOverall: z.number().min(1).max(5).nullable(),
});

export const analyticsMenuItemPerformanceSchema = z.strictObject({
  menuItemId: z.uuid(),
  name: z.string().min(1),
  categoryName: z.string().min(1),
  reviewCount: z.int().nonnegative(),
  avgScore: z.number().min(1).max(5),
  recommendRatePct: z.number().min(0).max(100),
  isArchived: z.boolean(),
});

export const merchantAnalyticsDiagnosisResponseSchema = z.strictObject({
  meta: merchantAnalyticsMetaSchema,
  reviewCount: z.int().nonnegative(),
  overallAverage: z.number().min(1).max(5).nullable(),
  wouldReturnRatePct: z.number().min(0).max(100).nullable(),
  wouldReturnSampleSize: z.int().nonnegative(),
  scoreDistribution: z
    .array(
      z.strictObject({
        score: z.int().min(1).max(5),
        count: z.int().nonnegative(),
        sharePct: z.number().min(0).max(100),
      }),
    )
    .length(5),
  aspects: z
    .array(
      z.strictObject({
        aspect: analyticsAspectKeySchema,
        average: z.number().min(1).max(5).nullable(),
        count: z.int().nonnegative(),
      }),
    )
    .length(5),
  waitTimeImpact: z.array(
    z.strictObject({
      waitTime: waitTimeSchema,
      count: z.int().nonnegative(),
      avgOverall: z.number().min(1).max(5).nullable(),
      wouldReturnRatePct: z.number().min(0).max(100).nullable(),
    }),
  ),
  byMealTime: z.array(analyticsDimensionBreakdownSchema),
  byServiceMode: z.array(analyticsDimensionBreakdownSchema),
  byOccasion: z.array(analyticsDimensionBreakdownSchema),
  spendDistribution: z.strictObject({
    sampleSize: z.int().nonnegative(),
    medianCents: z.int().nonnegative().nullable(),
    p25Cents: z.int().nonnegative().nullable(),
    p75Cents: z.int().nonnegative().nullable(),
    avgCents: z.int().nonnegative().nullable(),
  }),
  topTags: z.array(
    z.strictObject({
      tag: reviewTagSchema,
      count: z.int().positive(),
      avgOverall: z.number().min(1).max(5).nullable(),
    }),
  ),
  topMenuItems: z.array(analyticsMenuItemPerformanceSchema),
  alertMenuItems: z.array(analyticsMenuItemPerformanceSchema),
  customMenuItemMentions: z.array(
    z.strictObject({
      nameRedacted: z.string().min(1),
      count: z.int().positive(),
      avgScore: z.number().min(1).max(5),
    }),
  ),
  ownerReplies: z.strictObject({
    publishedReviews: z.int().nonnegative(),
    repliedCount: z.int().nonnegative(),
    unansweredCount: z.int().nonnegative(),
    replyRatePct: z.number().min(0).max(100).nullable(),
    medianReplyHours: z.number().nonnegative().nullable(),
  }),
});

export const merchantOkrTargetItemSchema = z.strictObject({
  metricKey: merchantOkrMetricKeySchema,
  targetValue: z.number().positive(),
  periodKind: merchantOkrPeriodKindSchema,
});

export const merchantOkrTargetWithMetaSchema = merchantOkrTargetItemSchema.extend({
  isCustomTarget: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
});

export const merchantOkrTargetsResponseSchema = z.strictObject({
  targets: z.array(merchantOkrTargetWithMetaSchema),
});

export const upsertMerchantOkrTargetsRequestSchema = z
  .strictObject({
    targets: z
      .array(merchantOkrTargetItemSchema)
      .min(1, 'Indicá al menos una meta para guardar')
      .max(6)
      .refine(
        (items) => new Set(items.map((item) => item.metricKey)).size === items.length,
        'No repitas métricas en la lista de metas',
      ),
  })
  .superRefine(({ targets }, ctx) => {
    for (const [index, target] of targets.entries()) {
      if (
        target.metricKey === 'visits_total' &&
        (!Number.isInteger(target.targetValue) || target.targetValue < 1)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['targets', index, 'targetValue'],
          message: 'La meta de visitas tiene que ser un número entero mayor o igual a 1',
        });
      }
      if (
        target.metricKey === 'average_score' &&
        (target.targetValue < 1 || target.targetValue > 5)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['targets', index, 'targetValue'],
          message: 'La meta de puntuación tiene que estar entre 1 y 5',
        });
      }
      if (target.metricKey.endsWith('_pct') && target.targetValue > 100) {
        ctx.addIssue({
          code: 'custom',
          path: ['targets', index, 'targetValue'],
          message: 'Una meta en porcentaje no puede superar el 100 %',
        });
      }
    }
  });

export type VisitMethod = z.infer<typeof visitMethodSchema>;
export type MerchantAnalyticsPreset = z.infer<typeof merchantAnalyticsPresetSchema>;
export type MerchantAnalyticsCompare = z.infer<typeof merchantAnalyticsCompareSchema>;
export type MerchantAnalyticsGranularity = z.infer<typeof merchantAnalyticsGranularitySchema>;
export type MerchantAnalyticsEffectiveGranularity = z.infer<
  typeof merchantAnalyticsEffectiveGranularitySchema
>;
export type MerchantAnalyticsCustomerSegment = z.infer<
  typeof merchantAnalyticsCustomerSegmentSchema
>;
export type MerchantRfmSegment = z.infer<typeof merchantRfmSegmentSchema>;
export type MerchantAnalyticsQuery = z.infer<typeof merchantAnalyticsQuerySchema>;
export type MerchantAnalyticsExportQuery = z.infer<typeof merchantAnalyticsExportQuerySchema>;
export type MerchantAnalyticsMeta = z.infer<typeof merchantAnalyticsMetaSchema>;
export type KpiComparison = z.infer<typeof kpiComparisonSchema>;
export type OkrProgress = z.infer<typeof okrProgressSchema>;
export type MerchantAnalyticsOverviewResponse = z.infer<
  typeof merchantAnalyticsOverviewResponseSchema
>;
export type MerchantAnalyticsOperationsResponse = z.infer<
  typeof merchantAnalyticsOperationsResponseSchema
>;
export type MerchantAnalyticsCustomersResponse = z.infer<
  typeof merchantAnalyticsCustomersResponseSchema
>;
export type MerchantAnalyticsLoyaltyResponse = z.infer<
  typeof merchantAnalyticsLoyaltyResponseSchema
>;
export type MerchantAnalyticsDiagnosisResponse = z.infer<
  typeof merchantAnalyticsDiagnosisResponseSchema
>;
export type MerchantOkrTargetsResponse = z.infer<typeof merchantOkrTargetsResponseSchema>;
export type UpsertMerchantOkrTargetsRequest = z.infer<typeof upsertMerchantOkrTargetsRequestSchema>;
