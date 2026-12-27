// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  exportFullReportJson,
  exportFullWorkbookXlsx,
  fetchFullAnalyticsReport,
  parseFilenameFromDisposition,
} from './analytics-export';
import { DEFAULT_ANALYTICS_FILTERS } from './analytics-filters';

const writeXlsxSpy = vi.fn<
  (
    sheets: { sheet: string; data: unknown[][] }[],
    options?: unknown,
  ) => { toBlob: () => Promise<Blob> }
>(() => ({
  toBlob: () =>
    Promise.resolve(
      new Blob(['xlsx'], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ),
}));

vi.mock('write-excel-file/browser', () => ({
  default: writeXlsxSpy,
}));

const meta = {
  generatedAt: '2026-12-26T18:00:00.000Z',
  timeZone: 'America/Argentina/Buenos_Aires',
  period: { from: '2026-11-27', to: '2026-12-26', days: 30 },
  previousPeriod: null,
  granularity: 'day' as const,
  appliedFilters: {
    preset: '30d' as const,
    compare: 'none' as const,
    granularity: 'auto' as const,
    method: null,
    dayOfWeek: null,
    staffId: null,
    customerSegment: 'all' as const,
    mealTime: null,
    serviceMode: null,
    occasion: null,
    waitTime: null,
    categoryId: null,
  },
};

const kpi = (metricId: string) => ({
  metricId,
  value: null,
  previousValue: null,
  delta: null,
  deltaPct: null,
});

function makeEmptySectionPayloads() {
  return {
    overview: {
      meta,
      kpis: {
        visitsTotal: kpi('visits_total'),
        uniqueCustomers: kpi('unique_customers'),
        returningRatePct: kpi('returning_rate_pct'),
        redemptionsDelivered: kpi('redemptions_delivered'),
        periodAverageScore: kpi('average_score'),
        cumulativeAverageScore: { value: null, reviewCount: 0, isNew: true },
        wouldReturnRatePct: kpi('would_return_rate_pct'),
        newFavorites: kpi('new_favorites'),
        totalFavorites: 0,
        reviewConversionPct: kpi('review_conversion_pct'),
        reviewReplyRatePct: kpi('review_reply_rate_pct'),
      },
      okrs: [],
      guardrails: {
        voidedVisitRatePct: kpi('voided_visit_rate_pct'),
        lowRatingRatePct: kpi('low_rating_rate_pct'),
        expiredRedemptionRatePct: kpi('expired_redemption_rate_pct'),
        stampsExpiring30d: 0,
      },
      series: [],
      anomalies: [],
    },
    operations: {
      meta,
      heatmap: [],
      byDayOfWeek: Array.from({ length: 7 }, (_, dayOfWeek) => ({
        dayOfWeek,
        visits: 0,
        sharePct: 0,
      })),
      peakSlots: [],
      idleOpenSlots: [],
      byMethod: { customerShows: 0, customerScans: 0 },
      byStaff: [],
      voidedSummary: {
        voidedCount: 1,
        voidedRatePct: 100,
        topReasons: [{ reason: '=EVIL()', count: 1 }],
      },
    },
    customers: {
      meta,
      summary: {
        uniqueCustomers: 0,
        newCustomers: 0,
        returningCustomers: 0,
        returningRatePct: null,
        avgVisitsPerCustomer: null,
        medianVisitsPerCustomer: null,
      },
      rfmSegments: [],
      cohorts: [],
      topCustomers: [],
    },
    loyalty: {
      meta,
      program: { expirationDays: 180 },
      stamps: {
        issuedInPeriod: 0,
        redeemedInPeriod: 0,
        expiredInPeriod: 0,
        voidedInPeriod: 0,
        redemptionRatePct: null,
        expirationRatePct: null,
        activeBalance: 0,
        expiringIn30d: 0,
      },
      redemptionFunnel: {
        requested: 0,
        delivered: 0,
        expired: 0,
        cancelled: 0,
        deliveryRatePct: null,
        expirationRatePct: null,
        medianDeliveryMinutes: null,
      },
      rewardsRanking: [],
    },
    diagnosis: {
      meta,
      reviewCount: 0,
      overallAverage: null,
      wouldReturnRatePct: null,
      wouldReturnSampleSize: 0,
      scoreDistribution: [5, 4, 3, 2, 1].map((score) => ({ score, count: 0, sharePct: 0 })),
      aspects: [
        { aspect: 'food' as const, average: null, count: 0 },
        { aspect: 'service' as const, average: null, count: 0 },
        { aspect: 'ambience' as const, average: null, count: 0 },
        { aspect: 'cleanliness' as const, average: null, count: 0 },
        { aspect: 'value_for_money' as const, average: null, count: 0 },
      ],
      waitTimeImpact: [],
      byMealTime: [],
      byServiceMode: [],
      byOccasion: [],
      spendDistribution: {
        sampleSize: 0,
        medianCents: null,
        p25Cents: null,
        p75Cents: null,
        avgCents: null,
      },
      topTags: [],
      topMenuItems: [],
      alertMenuItems: [],
      customMenuItemMentions: [],
      ownerReplies: {
        publishedReviews: 0,
        repliedCount: 0,
        unansweredCount: 0,
        replyRatePct: null,
        medianReplyHours: null,
      },
    },
  };
}

let capturedBlobs: Blob[] = [];

beforeEach(() => {
  capturedBlobs = [];
  writeXlsxSpy.mockClear();
  vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
    if (obj instanceof Blob) capturedBlobs.push(obj);
    return 'blob:test';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('helpers de exportación de analítica', () => {
  it('extrae el nombre de archivo de Content-Disposition o usa el fallback', () => {
    expect(
      parseFilenameFromDisposition('attachment; filename="cartio-report.csv"', 'fallback.csv'),
    ).toBe('cartio-report.csv');
    expect(parseFilenameFromDisposition(null, 'fallback.csv')).toBe('fallback.csv');
  });

  it('falla limpio si uno de los 5 endpoints de fetchFullAnalyticsReport devuelve error', async () => {
    const payloads = makeEmptySectionPayloads();
    const client = {
      get: vi.fn((path: string) => {
        if (path.includes('/loyalty')) return Promise.reject(new Error('fallo loyalty'));
        if (path.includes('/overview')) return Promise.resolve(payloads.overview);
        if (path.includes('/operations')) return Promise.resolve(payloads.operations);
        if (path.includes('/customers')) return Promise.resolve(payloads.customers);
        return Promise.resolve(payloads.diagnosis);
      }),
      getText: vi.fn(),
    };

    await expect(
      fetchFullAnalyticsReport(client as never, 'm-1', DEFAULT_ANALYTICS_FILTERS),
    ).rejects.toThrow('fallo loyalty');
  });

  it('genera Excel vacío con 6 hojas neutralizando prefijos de fórmula y JSON completo', async () => {
    const payloads = makeEmptySectionPayloads();
    const client = {
      get: vi.fn((path: string) => {
        if (path.includes('/overview')) return Promise.resolve(payloads.overview);
        if (path.includes('/operations')) return Promise.resolve(payloads.operations);
        if (path.includes('/customers')) return Promise.resolve(payloads.customers);
        if (path.includes('/loyalty')) return Promise.resolve(payloads.loyalty);
        return Promise.resolve(payloads.diagnosis);
      }),
      getText: vi.fn(),
    };

    await exportFullWorkbookXlsx(client as never, 'm-1', DEFAULT_ANALYTICS_FILTERS);
    expect(writeXlsxSpy).toHaveBeenCalledOnce();
    const sheets = writeXlsxSpy.mock.calls[0]?.[0];
    expect(sheets).toHaveLength(6);
    const serialized = JSON.stringify(sheets);
    expect(serialized).toContain("'=EVIL()");
    expect(serialized).toContain('Muestra (reseñas)');
    expect(serialized).toContain('Sin días atípicos detectados en el período');
    expect(serialized).toContain('Sin datos de cohortes en el período');

    capturedBlobs = [];
    await exportFullReportJson(client as never, 'm-1', DEFAULT_ANALYTICS_FILTERS);
    expect(capturedBlobs).toHaveLength(1);
    const parsed = JSON.parse(await capturedBlobs[0]!.text()) as {
      schemaVersion: number;
      sections: Record<string, unknown>;
    };
    expect(parsed.schemaVersion).toBe(1);
    expect(Object.keys(parsed.sections).sort()).toEqual([
      'customers',
      'diagnosis',
      'loyalty',
      'operations',
      'overview',
    ]);
  });
});
