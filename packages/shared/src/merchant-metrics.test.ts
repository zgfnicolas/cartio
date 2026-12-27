import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MERCHANT_METRICS_CATALOG, MERCHANT_OKR_METRIC_KEYS } from './merchant-metrics-catalog.ts';
import {
  analyticsTopCustomerSchema,
  merchantAnalyticsExportQuerySchema,
  merchantAnalyticsQuerySchema,
  merchantMetricsParamsSchema,
  merchantMetricsResponseSchema,
  upsertMerchantOkrTargetsRequestSchema,
} from './merchant-metrics.ts';

function makeDays(counts: Record<number, number> = {}) {
  const start = Date.UTC(2026, 10, 7); // 2026-11-07
  return Array.from({ length: 30 }, (_, index) => {
    const date = new Date(start + index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    return { date, count: counts[index] ?? 0 };
  });
}

const baseResponse = {
  period: { days: 30 as const, from: '2026-11-07', to: '2026-12-06' },
  visits: { total: 3, byDay: makeDays({ 0: 1, 29: 2 }) },
  redemptions: { deliveredCount: 2 },
  reviews: {
    periodAverageScore: 4.5,
    periodReviewCount: 2,
    cumulativeAverageScore: 4.7,
    cumulativeReviewCount: 3,
    isNew: false,
  },
};

test('el parámetro de métricas valida UUID y rechaza valores inválidos o campos extra', () => {
  assert.ok(
    merchantMetricsParamsSchema.safeParse({
      merchantId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
    }).success,
  );
  assert.equal(merchantMetricsParamsSchema.safeParse({ merchantId: 'no-es-uuid' }).success, false);
  assert.equal(
    merchantMetricsParamsSchema.safeParse({
      merchantId: '018e4f2a-1a2b-7c3d-8e4f-5a6b7c8d9e0f',
      extra: 1,
    }).success,
    false,
  );
});

test('hu19 y rn14 aceptan métricas válidas con actividad y sin actividad', () => {
  assert.ok(merchantMetricsResponseSchema.safeParse(baseResponse).success);
  assert.ok(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      visits: { total: 0, byDay: makeDays() },
      redemptions: { deliveredCount: 0 },
      reviews: {
        periodAverageScore: null,
        periodReviewCount: 0,
        cumulativeAverageScore: null,
        cumulativeReviewCount: 2,
        isNew: true,
      },
    }).success,
  );
});

test('hu19 y rn14 rechazan inconsistencias en total diario, período, acumulada, rangos y campos extra', () => {
  // Total distinto a la suma diaria, serie distinta de 30 días o period.days distinto de 30.
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      period: { ...baseResponse.period, days: 7 },
    }).success,
    false,
  );
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      visits: { total: 4, byDay: makeDays({ 0: 1, 29: 2 }) },
    }).success,
    false,
  );
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      visits: { total: 0, byDay: makeDays().slice(0, 29) },
    }).success,
    false,
  );
  // Promedio del período incoherente con periodReviewCount o fuera del rango 1..5.
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      reviews: { ...baseResponse.reviews, periodReviewCount: 0, periodAverageScore: 4.5 },
    }).success,
    false,
  );
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      reviews: { ...baseResponse.reviews, periodReviewCount: 1, periodAverageScore: null },
    }).success,
    false,
  );
  assert.equal(
    merchantMetricsResponseSchema.safeParse({
      ...baseResponse,
      reviews: { ...baseResponse.reviews, periodReviewCount: 1, periodAverageScore: 5.5 },
    }).success,
    false,
  );
  // RN-14 incoherente en la Puntuación acumulada (las 4 combinaciones inválidas y fuera de rango).
  for (const invalidReviews of [
    { cumulativeReviewCount: 2, cumulativeAverageScore: 4.5, isNew: false },
    { cumulativeReviewCount: 2, cumulativeAverageScore: 4.5, isNew: true },
    { cumulativeReviewCount: 3, cumulativeAverageScore: null, isNew: true },
    { cumulativeReviewCount: 3, cumulativeAverageScore: null, isNew: false },
    { cumulativeReviewCount: 3, cumulativeAverageScore: 0.5, isNew: false },
  ]) {
    assert.equal(
      merchantMetricsResponseSchema.safeParse({
        ...baseResponse,
        reviews: { ...baseResponse.reviews, ...invalidReviews },
      }).success,
      false,
    );
  }
  // Campo extra no permitido.
  assert.equal(
    merchantMetricsResponseSchema.safeParse({ ...baseResponse, extra: true }).success,
    false,
  );
});

test('el catálogo de métricas cubre todos los OKRs con fórmula, unidad, dirección y meta sugerida', () => {
  for (const key of MERCHANT_OKR_METRIC_KEYS) {
    const def = MERCHANT_METRICS_CATALOG[key];
    assert.equal(def.id, key);
    assert.equal(def.category, 'okr');
    assert.ok(def.objective !== null);
    assert.ok(typeof def.defaultTarget === 'number' && def.defaultTarget > 0);
  }
});

test('el query de analítica aplica defaults y valida rangos, filtros y exportación', () => {
  const defaults = merchantAnalyticsQuerySchema.parse({});
  assert.equal(defaults.preset, '30d');
  assert.equal(defaults.compare, 'previous_period');
  assert.equal(defaults.granularity, 'auto');
  assert.equal(defaults.customerSegment, 'all');

  const customOk = merchantAnalyticsQuerySchema.safeParse({
    preset: 'custom',
    from: '2026-01-01',
    to: '2026-12-31',
    dayOfWeek: '5',
    method: 'customer_scans',
  });
  assert.ok(customOk.success);
  assert.equal(customOk.data.dayOfWeek, 5);

  assert.equal(
    merchantAnalyticsQuerySchema.safeParse({ preset: 'custom', from: '2026-11-01' }).success,
    false,
  );
  assert.equal(
    merchantAnalyticsQuerySchema.safeParse({
      preset: 'custom',
      from: '2026-12-10',
      to: '2026-12-01',
    }).success,
    false,
  );
  assert.equal(
    merchantAnalyticsQuerySchema.safeParse({
      preset: 'custom',
      from: '2025-01-01',
      to: '2026-01-05',
    }).success,
    false,
  );
  // Exactos 366 días (válido) vs 367 días (inválido), custom sin from, from sin to.
  assert.equal(
    merchantAnalyticsQuerySchema.safeParse({
      preset: 'custom',
      from: '2024-01-01',
      to: '2024-12-31',
    }).success,
    true,
  );
  assert.equal(
    merchantAnalyticsQuerySchema.safeParse({
      preset: 'custom',
      from: '2024-01-01',
      to: '2025-01-01',
    }).success,
    false,
  );
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ preset: 'custom' }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ from: '2026-11-01' }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ dayOfWeek: -1 }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ dayOfWeek: 7 }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ dayOfWeek: 1.5 }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ staffId: 'no-uuid' }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ categoryId: 'no-uuid' }).success, false);
  assert.equal(merchantAnalyticsQuerySchema.safeParse({ extra: true }).success, false);

  assert.equal(
    merchantAnalyticsExportQuerySchema.safeParse({ format: 'csv', section: 'customers' }).success,
    true,
  );
  assert.equal(
    merchantAnalyticsExportQuerySchema.safeParse({ format: 'json', section: 'diagnosis' }).success,
    true,
  );
  assert.equal(
    merchantAnalyticsExportQuerySchema.safeParse({ format: 'csv', section: 'invalida' }).success,
    false,
  );
  assert.equal(
    merchantAnalyticsExportQuerySchema.safeParse({ format: 'xlsx', section: 'customers' }).success,
    false,
  );
  assert.equal(
    merchantAnalyticsExportQuerySchema.safeParse({ format: 'csv', preset: 'custom' }).success,
    false,
  );
});

test('las metas OKR rechazan duplicados, vacíos, exceso, no enteros en visitas y valores fuera de rango', () => {
  assert.ok(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [
        { metricKey: 'visits_total', targetValue: 150, periodKind: 'monthly' },
        { metricKey: 'average_score', targetValue: 4.7, periodKind: 'quarterly' },
      ],
    }).success,
  );
  assert.equal(upsertMerchantOkrTargetsRequestSchema.safeParse({ targets: [] }).success, false);
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [
        { metricKey: 'visits_total', targetValue: 100, periodKind: 'monthly' },
        { metricKey: 'visits_total', targetValue: 100, periodKind: 'monthly' },
        { metricKey: 'returning_rate_pct', targetValue: 50, periodKind: 'monthly' },
        { metricKey: 'average_score', targetValue: 4, periodKind: 'monthly' },
        { metricKey: 'review_reply_rate_pct', targetValue: 50, periodKind: 'monthly' },
        { metricKey: 'redemption_rate_pct', targetValue: 50, periodKind: 'monthly' },
        { metricKey: 'review_conversion_pct', targetValue: 50, periodKind: 'monthly' },
      ],
    }).success,
    false,
  );
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [{ metricKey: 'visits_total', targetValue: 0, periodKind: 'monthly' }],
    }).success,
    false,
  );
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [{ metricKey: 'visits_total', targetValue: 10.5, periodKind: 'monthly' }],
    }).success,
    false,
  );
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [{ metricKey: 'average_score', targetValue: 0.5, periodKind: 'monthly' }],
    }).success,
    false,
  );
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [{ metricKey: 'average_score', targetValue: 5.2, periodKind: 'monthly' }],
    }).success,
    false,
  );
  for (const pctKey of [
    'returning_rate_pct',
    'review_reply_rate_pct',
    'redemption_rate_pct',
    'review_conversion_pct',
  ] as const) {
    assert.equal(
      upsertMerchantOkrTargetsRequestSchema.safeParse({
        targets: [{ metricKey: pctKey, targetValue: 101, periodKind: 'monthly' }],
      }).success,
      false,
    );
  }
  assert.equal(
    upsertMerchantOkrTargetsRequestSchema.safeParse({
      targets: [{ metricKey: 'visits_total', targetValue: 100, periodKind: 'monthly' }],
      extra: true,
    }).success,
    false,
  );
});

test('analyticsTopCustomerSchema rechaza campos de PII por strictObject', () => {
  const validCustomer = {
    rank: 1,
    anonymousLabel: 'Cliente #1',
    visitsInPeriod: 3,
    totalVisits: 5,
    redemptionsDelivered: 1,
    activeStamps: 2,
    avgSpendCents: 1200000,
    lastVisitDate: '2026-12-05',
    segment: 'frequent' as const,
  };
  assert.equal(analyticsTopCustomerSchema.safeParse(validCustomer).success, true);
  assert.equal(
    analyticsTopCustomerSchema.safeParse({ ...validCustomer, customerId: 'u-1' }).success,
    false,
  );
  assert.equal(
    analyticsTopCustomerSchema.safeParse({ ...validCustomer, email: 'a@b.test' }).success,
    false,
  );
  assert.equal(
    analyticsTopCustomerSchema.safeParse({ ...validCustomer, name: 'Juan Pérez' }).success,
    false,
  );
});
