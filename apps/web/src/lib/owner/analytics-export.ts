'use client';

import {
  MERCHANT_METRICS_CATALOG,
  merchantAnalyticsCustomersResponseSchema,
  merchantAnalyticsDiagnosisResponseSchema,
  merchantAnalyticsLoyaltyResponseSchema,
  merchantAnalyticsOperationsResponseSchema,
  merchantAnalyticsOverviewResponseSchema,
  type MealTime,
  type MerchantAnalyticsCustomersResponse,
  type MerchantAnalyticsDiagnosisResponse,
  type MerchantAnalyticsLoyaltyResponse,
  type MerchantAnalyticsOperationsResponse,
  type MerchantAnalyticsOverviewResponse,
  type MerchantMetricId,
  type Occasion,
  type ServiceMode,
} from '@cartio/shared';
import type { Row, Sheet } from 'write-excel-file/browser';
import type { apiClient } from '@/lib/api/client';
import {
  ASPECT_LABELS,
  DAY_OF_WEEK_FULL,
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  OKR_PERIOD_LABELS,
  OKR_STATUS_LABELS,
  REVIEW_TAG_LABELS,
  RFM_SEGMENT_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
  describeActiveFilters,
  toApiQueryString,
  type AnalyticsFilterState,
} from './analytics-filters';

export type ExportSection = 'overview' | 'operations' | 'customers' | 'loyalty' | 'diagnosis';
export type ExportFileFormat = 'csv' | 'json';

export type FullAnalyticsReport = {
  overview: MerchantAnalyticsOverviewResponse;
  operations: MerchantAnalyticsOperationsResponse;
  customers: MerchantAnalyticsCustomersResponse;
  loyalty: MerchantAnalyticsLoyaltyResponse;
  diagnosis: MerchantAnalyticsDiagnosisResponse;
};

type ClientLike = Pick<typeof apiClient, 'get' | 'getText'>;

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const GRANULARITY_LABELS = {
  day: 'Diaria',
  week: 'Semanal',
  month: 'Mensual',
} as const;

export function parseFilenameFromDisposition(header: string | null, fallback: string): string {
  if (!header) return fallback;
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] ? match[1] : fallback;
}

export function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function exportSectionFile(
  client: ClientLike,
  merchantId: string,
  filters: AnalyticsFilterState,
  section: ExportSection,
  format: ExportFileFormat,
) {
  const params = new URLSearchParams(toApiQueryString(filters));
  params.set('section', section);
  params.set('format', format);

  const response = await client.getText(
    `/merchants/${encodeURIComponent(merchantId)}/metrics/export?${params.toString()}`,
    {
      auth: true,
      accept:
        format === 'csv'
          ? 'text/csv, application/problem+json'
          : 'application/json, application/problem+json',
    },
  );

  const fallbackName = `cartio-metricas-${section}.${format}`;
  const filename = parseFilenameFromDisposition(response.contentDisposition, fallbackName);
  const mime =
    response.contentType ??
    (format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8');
  triggerBrowserDownload(new Blob([response.text], { type: mime }), filename);
}

const FORMULA_PREFIX = /^[\s\u00a0]*[=+\-@]|^[\t\r\n]/;

function sanitizeSpreadsheetText(value: string): string {
  return FORMULA_PREFIX.test(value) ? `'${value}` : value;
}

const boldHeader = (cells: readonly string[]): Row =>
  cells.map((value) => ({ value, fontWeight: 'bold' as const }));

const centsToArs = (cents: number | null) =>
  cents === null ? null : Number((cents / 100).toFixed(2));

export async function fetchFullAnalyticsReport(
  client: ClientLike,
  merchantId: string,
  filters: AnalyticsFilterState,
): Promise<FullAnalyticsReport> {
  const qs = toApiQueryString(filters);
  const suffix = qs ? `?${qs}` : '';
  const base = `/merchants/${encodeURIComponent(merchantId)}/metrics`;

  const [overview, operations, customers, loyalty, diagnosis] = await Promise.all([
    client.get(`${base}/overview${suffix}`, {
      auth: true,
      response: merchantAnalyticsOverviewResponseSchema,
    }),
    client.get(`${base}/operations${suffix}`, {
      auth: true,
      response: merchantAnalyticsOperationsResponseSchema,
    }),
    client.get(`${base}/customers${suffix}`, {
      auth: true,
      response: merchantAnalyticsCustomersResponseSchema,
    }),
    client.get(`${base}/loyalty${suffix}`, {
      auth: true,
      response: merchantAnalyticsLoyaltyResponseSchema,
    }),
    client.get(`${base}/diagnosis${suffix}`, {
      auth: true,
      response: merchantAnalyticsDiagnosisResponseSchema,
    }),
  ]);

  return { overview, operations, customers, loyalty, diagnosis };
}

export async function exportFullReportJson(
  client: ClientLike,
  merchantId: string,
  filters: AnalyticsFilterState,
) {
  const report = await fetchFullAnalyticsReport(client, merchantId, filters);
  const { period, previousPeriod, timeZone, granularity, appliedFilters } = report.overview.meta;

  const payload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    period,
    previousPeriod,
    timeZone,
    granularity,
    appliedFilters,
    activeFilterLabels: describeActiveFilters(filters),
    sections: report,
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json; charset=utf-8',
  });
  triggerBrowserDownload(blob, `cartio-informe-completo-${period.from}-${period.to}.json`);
}

export async function exportFullWorkbookXlsx(
  client: ClientLike,
  merchantId: string,
  filters: AnalyticsFilterState,
) {
  const { overview, operations, customers, loyalty, diagnosis } = await fetchFullAnalyticsReport(
    client,
    merchantId,
    filters,
  );

  const { period, previousPeriod, timeZone, granularity, generatedAt } = overview.meta;
  const activeFilterLabels = describeActiveFilters(filters);

  const kpiPairs: readonly [MerchantMetricId, typeof overview.kpis.visitsTotal][] = [
    ['visits_total', overview.kpis.visitsTotal],
    ['unique_customers', overview.kpis.uniqueCustomers],
    ['returning_rate_pct', overview.kpis.returningRatePct],
    ['redemptions_delivered', overview.kpis.redemptionsDelivered],
    ['average_score', overview.kpis.periodAverageScore],
    ['would_return_rate_pct', overview.kpis.wouldReturnRatePct],
    ['new_favorites', overview.kpis.newFavorites],
    ['review_conversion_pct', overview.kpis.reviewConversionPct],
    ['review_reply_rate_pct', overview.kpis.reviewReplyRatePct],
    ['voided_visit_rate_pct', overview.guardrails.voidedVisitRatePct],
    ['low_rating_rate_pct', overview.guardrails.lowRatingRatePct],
    ['expired_redemption_rate_pct', overview.guardrails.expiredRedemptionRatePct],
  ];

  const summaryRows: Row[] = [
    boldHeader([
      'Informe analítico de Cartio',
      `${period.from} a ${period.to} (${period.days} días)`,
    ]),
    [
      'Período comparado',
      previousPeriod ? `${previousPeriod.from} a ${previousPeriod.to}` : 'Sin comparación',
      'Granularidad',
      GRANULARITY_LABELS[granularity],
    ],
    ['Zona horaria', timeZone, 'Generado', generatedAt],
    [
      'Filtros aplicados',
      activeFilterLabels.length > 0 ? activeFilterLabels.join(' · ') : 'Sin filtros adicionales',
    ],
    [],
    boldHeader([
      'Métrica',
      'Categoría',
      'Valor actual',
      'Período anterior',
      'Variación',
      'Variación %',
      'Fórmula',
    ]),
    ...kpiPairs.map(([id, kpi]) => {
      const def = MERCHANT_METRICS_CATALOG[id];
      return [
        def.label,
        def.category,
        kpi.value,
        kpi.previousValue,
        kpi.delta,
        kpi.deltaPct,
        def.formula,
      ];
    }),
    [
      MERCHANT_METRICS_CATALOG.cumulative_average_score.label,
      'kpi',
      overview.kpis.cumulativeAverageScore.value,
      null,
      null,
      null,
      `${overview.kpis.cumulativeAverageScore.reviewCount} reseñas${overview.kpis.cumulativeAverageScore.isNew ? ' (Nuevo: visible desde 3 reseñas, RN-14)' : ''}`,
    ],
    [
      MERCHANT_METRICS_CATALOG.total_favorites.label,
      'kpi',
      overview.kpis.totalFavorites,
      null,
      null,
      null,
      MERCHANT_METRICS_CATALOG.total_favorites.formula,
    ],
    [
      MERCHANT_METRICS_CATALOG.stamps_expiring_30d.label,
      'guardrail',
      overview.guardrails.stampsExpiring30d,
      null,
      null,
      null,
      MERCHANT_METRICS_CATALOG.stamps_expiring_30d.formula,
    ],
    [],
    boldHeader([
      'Objetivo (OKR)',
      'Key Result',
      'Actual',
      'Meta',
      'Avance %',
      'Estado',
      'Horizonte',
      'Origen meta',
    ]),
    ...overview.okrs.map((okr) => [
      okr.objective,
      okr.label,
      okr.currentValue,
      okr.targetValue,
      okr.progressPct,
      OKR_STATUS_LABELS[okr.status],
      OKR_PERIOD_LABELS[okr.periodKind],
      okr.isCustomTarget ? 'Propia' : 'Sugerida',
    ]),
    [],
    boldHeader([
      'Días atípicos detectados (MAD)',
      'Visitas',
      'Mediana esperada',
      'Desvío %',
      'Z-score',
      'Tipo',
    ]),
    ...(overview.anomalies.length === 0
      ? [['Sin días atípicos detectados en el período']]
      : overview.anomalies.map((item) => [
          item.date,
          item.visits,
          item.expectedMedian,
          item.deviationPct,
          item.zScore,
          item.direction === 'high' ? 'Pico inusual' : 'Caída inusual',
        ])),
  ];

  const seriesRows: Row[] = [
    boldHeader([
      'Fecha / Bucket',
      'Etiqueta',
      'Visitas',
      'Visitas anteriores',
      'Canjes entregados',
      'Reseñas',
      'Día atípico',
      'Dirección',
      'Z-score',
    ]),
    ...overview.series.map((point) => [
      point.bucket,
      point.label,
      point.visits,
      point.previousVisits,
      point.redemptions,
      point.reviews,
      point.isAnomaly ? 'Sí' : 'No',
      point.anomalyDirection,
      point.anomalyZScore,
    ]),
  ];

  const totalMethodVisits = operations.byMethod.customerShows + operations.byMethod.customerScans;
  const methodShare = (count: number) =>
    totalMethodVisits > 0 ? Number(((count / totalMethodVisits) * 100).toFixed(1)) : 0;

  const orderedDays = WEEKDAY_ORDER.map(
    (day) =>
      operations.byDayOfWeek.find((d) => d.dayOfWeek === day) ?? {
        dayOfWeek: day,
        visits: 0,
        sharePct: 0,
      },
  );

  const operationsRows: Row[] = [
    boldHeader(['Día', 'Hora', 'Visitas', 'Franja abierta']),
    ...operations.heatmap.map((cell) => [
      DAY_OF_WEEK_FULL[cell.dayOfWeek] ?? String(cell.dayOfWeek),
      `${String(cell.hour).padStart(2, '0')}:00`,
      cell.visits,
      cell.isOpen ? 'Sí' : 'No',
    ]),
    [],
    boldHeader(['Distribución por día de la semana', 'Visitas', '% participación']),
    ...orderedDays.map((day) => [
      DAY_OF_WEEK_FULL[day.dayOfWeek] ?? String(day.dayOfWeek),
      day.visits,
      day.sharePct,
    ]),
    [],
    boldHeader(['Franjas pico', 'Hora', 'Visitas']),
    ...(operations.peakSlots.length === 0
      ? [['Sin franjas pico registradas']]
      : operations.peakSlots.map((slot) => [
          DAY_OF_WEEK_FULL[slot.dayOfWeek] ?? String(slot.dayOfWeek),
          `${String(slot.hour).padStart(2, '0')}:00`,
          slot.visits,
        ])),
    [],
    boldHeader(['Franjas abiertas con menor demanda', 'Hora', 'Visitas']),
    ...(operations.idleOpenSlots.length === 0
      ? [['Sin franjas ociosas registradas']]
      : operations.idleOpenSlots.map((slot) => [
          DAY_OF_WEEK_FULL[slot.dayOfWeek] ?? String(slot.dayOfWeek),
          `${String(slot.hour).padStart(2, '0')}:00`,
          slot.visits,
        ])),
    [],
    boldHeader(['Método de registro QR', 'Visitas', '%']),
    [
      'QR del cliente (caja escanea)',
      operations.byMethod.customerShows,
      methodShare(operations.byMethod.customerShows),
    ],
    [
      'QR del comercio (cliente escanea)',
      operations.byMethod.customerScans,
      methodShare(operations.byMethod.customerScans),
    ],
    [],
    boldHeader(['Miembro de caja', 'Visitas confirmadas', 'Canjes entregados']),
    ...operations.byStaff.map((s) => [
      sanitizeSpreadsheetText(s.staffShortName),
      s.visitsConfirmed,
      s.redemptionsDelivered,
    ]),
    [],
    boldHeader(['Visitas anuladas (RN-25)', 'Valor']),
    ['Total anuladas', operations.voidedSummary.voidedCount],
    ['Tasa sobre registradas (%)', operations.voidedSummary.voidedRatePct],
    [],
    boldHeader(['Motivo de anulación', 'Cantidad']),
    ...(operations.voidedSummary.topReasons.length === 0
      ? [['Sin anulaciones registradas en el período']]
      : operations.voidedSummary.topReasons.map((r) => [
          sanitizeSpreadsheetText(r.reason),
          r.count,
        ])),
  ];

  const maxCohortOffset = customers.cohorts.reduce(
    (max, row) => Math.max(max, ...row.retention.map((r) => r.monthOffset)),
    0,
  );
  const cohortOffsets =
    customers.cohorts.length === 0
      ? []
      : Array.from({ length: maxCohortOffset + 1 }, (_, index) => index);

  // Privacidad estricta: alias anónimo Cliente #N, sin PII.
  const customersRows: Row[] = [
    boldHeader(['Resumen de clientes', 'Valor']),
    ['Clientes únicos', customers.summary.uniqueCustomers],
    ['Clientes nuevos', customers.summary.newCustomers],
    ['Clientes recurrentes', customers.summary.returningCustomers],
    ['Tasa de retorno (%)', customers.summary.returningRatePct],
    ['Promedio visitas / cliente', customers.summary.avgVisitsPerCustomer],
    ['Mediana visitas / cliente', customers.summary.medianVisitsPerCustomer],
    [],
    boldHeader(['Segmento RFM', 'Cantidad', '%']),
    ...customers.rfmSegments.map((seg) => [
      RFM_SEGMENT_LABELS[seg.segment],
      seg.count,
      seg.sharePct,
    ]),
    [],
    boldHeader([
      'Cohorte (YYYY-MM)',
      'Tamaño cohorte',
      ...cohortOffsets.map((offset) => `Mes ${offset}`),
    ]),
    ...(customers.cohorts.length === 0
      ? [['Sin datos de cohortes en el período']]
      : customers.cohorts.map((cohort) => {
          const byOffset = new Map(cohort.retention.map((item) => [item.monthOffset, item]));
          return [
            cohort.cohortMonth,
            cohort.cohortSize,
            ...cohortOffsets.map((offset) => {
              const cell = byOffset.get(offset);
              return cell ? `${cell.retentionPct} % (${cell.retainedCustomers})` : null;
            }),
          ];
        })),
    [],
    boldHeader([
      'Posición',
      'Cliente (anónimo)',
      'Visitas en período',
      'Visitas históricas',
      'Canjes entregados',
      'Sellos vigentes',
      'Gasto prom. (ARS)',
      'Última visita',
      'Segmento RFM',
    ]),
    ...customers.topCustomers.map((c) => [
      c.rank,
      c.anonymousLabel,
      c.visitsInPeriod,
      c.totalVisits,
      c.redemptionsDelivered,
      c.activeStamps,
      centsToArs(c.avgSpendCents),
      c.lastVisitDate,
      RFM_SEGMENT_LABELS[c.segment],
    ]),
  ];

  const loyaltyRows: Row[] = [
    boldHeader(['Indicador de sellos y canjes', 'Valor']),
    ['Plazo de vencimiento (días)', loyalty.program.expirationDays],
    ['Sellos emitidos en período', loyalty.stamps.issuedInPeriod],
    ['Sellos canjeados en período', loyalty.stamps.redeemedInPeriod],
    ['Sellos vencidos en período', loyalty.stamps.expiredInPeriod],
    ['Sellos anulados en período', loyalty.stamps.voidedInPeriod],
    ['Tasa de canje de sellos (%)', loyalty.stamps.redemptionRatePct],
    ['Tasa de vencimiento de sellos (%)', loyalty.stamps.expirationRatePct],
    ['Saldo activo hoy', loyalty.stamps.activeBalance],
    ['Por vencer en 30 días', loyalty.stamps.expiringIn30d],
    ['Canjes solicitados', loyalty.redemptionFunnel.requested],
    ['Canjes entregados', loyalty.redemptionFunnel.delivered],
    ['Canjes vencidos', loyalty.redemptionFunnel.expired],
    ['Canjes cancelados', loyalty.redemptionFunnel.cancelled],
    ['Efectividad de entrega (%)', loyalty.redemptionFunnel.deliveryRatePct],
    ['Tasa de vencimiento de canjes (%)', loyalty.redemptionFunnel.expirationRatePct],
    ['Entrega mediana (min)', loyalty.redemptionFunnel.medianDeliveryMinutes],
    [],
    boldHeader([
      'Recompensa',
      'Producto',
      'Costo (sellos)',
      'Activa',
      'Entregas',
      'Valor menú (ARS)',
    ]),
    ...loyalty.rewardsRanking.map((r) => [
      sanitizeSpreadsheetText(r.rewardName),
      sanitizeSpreadsheetText(r.menuItemName),
      r.stampCost,
      r.active ? 'Sí' : 'No',
      r.deliveredCount,
      centsToArs(r.estimatedMenuValueCents),
    ]),
  ];

  const diagnosisRows: Row[] = [
    boldHeader(['Resumen de reseñas y respuestas del dueño', 'Valor']),
    ['Reseñas en el período', diagnosis.reviewCount],
    ['Promedio general (1-5)', diagnosis.overallAverage],
    ['Volvería al comercio (%)', diagnosis.wouldReturnRatePct],
    ['Base volvería', diagnosis.wouldReturnSampleSize],
    ['Reseñas publicadas (respuestas)', diagnosis.ownerReplies.publishedReviews],
    ['Reseñas respondidas', diagnosis.ownerReplies.repliedCount],
    ['Reseñas sin responder', diagnosis.ownerReplies.unansweredCount],
    ['Tasa de respuesta del dueño (%)', diagnosis.ownerReplies.replyRatePct],
    ['Mediana tiempo de respuesta (h)', diagnosis.ownerReplies.medianReplyHours],
    [],
    boldHeader(['Distribución de estrellas (1-5)', 'Reseñas', '%']),
    ...diagnosis.scoreDistribution.map((row) => [
      `${row.score} ${row.score === 1 ? 'estrella' : 'estrellas'}`,
      row.count,
      row.sharePct,
    ]),
    [],
    boldHeader(['Distribución del gasto por persona (ARS)']),
    boldHeader(['Muestra (reseñas)', 'P25 (ARS)', 'Mediana (ARS)', 'P75 (ARS)', 'Promedio (ARS)']),
    [
      diagnosis.spendDistribution.sampleSize,
      centsToArs(diagnosis.spendDistribution.p25Cents),
      centsToArs(diagnosis.spendDistribution.medianCents),
      centsToArs(diagnosis.spendDistribution.p75Cents),
      centsToArs(diagnosis.spendDistribution.avgCents),
    ],
    [],
    boldHeader(['Aspecto', 'Promedio (1-5)', 'Respuestas']),
    ...diagnosis.aspects.map((a) => [ASPECT_LABELS[a.aspect], a.average, a.count]),
    [],
    boldHeader(['Espera', 'Reseñas', 'Promedio ★', '% Volvería']),
    ...diagnosis.waitTimeImpact.map((w) => [
      WAIT_TIME_LABELS[w.waitTime],
      w.count,
      w.avgOverall,
      w.wouldReturnRatePct,
    ]),
    [],
    boldHeader(['Dimensión', 'Categoría', 'Cantidad', '%', 'Promedio ★']),
    ...diagnosis.byMealTime.map((m) => [
      'Momento',
      MEAL_TIME_LABELS[m.key as MealTime] ?? m.key,
      m.count,
      m.sharePct,
      m.avgOverall,
    ]),
    ...diagnosis.byServiceMode.map((s) => [
      'Modalidad',
      SERVICE_MODE_LABELS[s.key as ServiceMode] ?? s.key,
      s.count,
      s.sharePct,
      s.avgOverall,
    ]),
    ...diagnosis.byOccasion.map((o) => [
      'Ocasión',
      OCCASION_LABELS[o.key as Occasion] ?? o.key,
      o.count,
      o.sharePct,
      o.avgOverall,
    ]),
    [],
    boldHeader(['Etiqueta', 'Menciones', 'Promedio ★']),
    ...diagnosis.topTags.map((t) => [REVIEW_TAG_LABELS[t.tag], t.count, t.avgOverall]),
    [],
    boldHeader([
      'Plato destacado',
      'Categoría',
      'Menciones',
      'Promedio ★',
      '% Recomienda',
      'Archivado',
    ]),
    ...diagnosis.topMenuItems.map((d) => [
      sanitizeSpreadsheetText(d.name),
      sanitizeSpreadsheetText(d.categoryName),
      d.reviewCount,
      d.avgScore,
      d.recommendRatePct,
      d.isArchived ? 'Sí' : 'No',
    ]),
    [],
    boldHeader([
      'Producto para revisar (puntaje ≤ 3,5 o recomendación < 60 %)',
      'Categoría',
      'Menciones',
      'Promedio ★',
      '% Recomienda',
      'Archivado',
    ]),
    ...(diagnosis.alertMenuItems.length === 0
      ? [['Ningún producto presenta puntaje de alerta en el período']]
      : diagnosis.alertMenuItems.map((d) => [
          sanitizeSpreadsheetText(d.name),
          sanitizeSpreadsheetText(d.categoryName),
          d.reviewCount,
          d.avgScore,
          d.recommendRatePct,
          d.isArchived ? 'Sí' : 'No',
        ])),
    [],
    boldHeader(['Producto fuera de carta (anonimizado)', 'Menciones', 'Promedio ★']),
    ...(diagnosis.customMenuItemMentions.length === 0
      ? [['Sin menciones fuera de carta en el período']]
      : diagnosis.customMenuItemMentions.map((m) => [
          sanitizeSpreadsheetText(m.nameRedacted),
          m.count,
          m.avgScore,
        ])),
  ];

  const sheets: Sheet<File>[] = [
    { sheet: 'Resumen y OKRs', data: summaryRows },
    { sheet: 'Serie temporal', data: seriesRows },
    { sheet: 'Horarios 7x24', data: operationsRows },
    { sheet: 'Clientes anónimos', data: customersRows },
    { sheet: 'Fidelización', data: loyaltyRows },
    { sheet: 'Diagnóstico y Platos', data: diagnosisRows },
  ];

  const { default: writeXlsxFile } = await import('write-excel-file/browser');
  const blob = await writeXlsxFile(sheets, {
    fontFamily: 'Inter',
    fontSize: 11,
  }).toBlob();
  triggerBrowserDownload(blob, `cartio-informe-completo-${period.from}-${period.to}.xlsx`);
}

export function printAnalyticsReport() {
  window.print();
}
