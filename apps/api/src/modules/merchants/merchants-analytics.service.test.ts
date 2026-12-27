import { merchantAnalyticsOverviewResponseSchema } from '@cartio/shared';
import { describe, expect, it, vi } from 'vitest';
import type { MerchantAnalyticsRepository } from './merchants-analytics.repository.ts';
import { createMerchantAnalyticsService } from './merchants-analytics.service.ts';
import { MerchantMetricsNotFoundError } from './merchants-metrics.service.ts';

const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const clock = new Date('2026-12-06T15:00:00Z');

const defaultQuery = {
  preset: '30d' as const,
  compare: 'previous_period' as const,
  granularity: 'auto' as const,
  customerSegment: 'all' as const,
};

function makeRepository(overrides: Partial<MerchantAnalyticsRepository> = {}) {
  const base: MerchantAnalyticsRepository = {
    getOverviewData: vi.fn().mockResolvedValue(undefined),
    getOperationsData: vi.fn().mockResolvedValue(undefined),
    getCustomersData: vi.fn().mockResolvedValue(undefined),
    getLoyaltyData: vi.fn().mockResolvedValue(undefined),
    getDiagnosisData: vi.fn().mockResolvedValue(undefined),
    getGoals: vi.fn().mockResolvedValue(undefined),
    upsertGoals: vi.fn().mockResolvedValue(undefined),
  };
  return { ...base, ...overrides };
}

describe('servicio de analítica ampliada del comercio', () => {
  it('rn24 lanza MerchantMetricsNotFoundError si el comercio está desactivado o no existe', async () => {
    const repository = makeRepository();
    const service = createMerchantAnalyticsService({ repository, now: () => clock });
    await expect(service.getOverview(merchantId, defaultQuery)).rejects.toBeInstanceOf(
      MerchantMetricsNotFoundError,
    );
  });

  it('protege la privacidad devolviendo solo alias anónimos Cliente #N en topCustomers y exportación', async () => {
    const repository = makeRepository({
      getCustomersData: vi.fn().mockResolvedValue({
        periodCustomers: [
          { customer_id: 'u-1', visits_in_period: 5, is_new: false },
          { customer_id: 'u-2', visits_in_period: 2, is_new: true },
        ],
        rfmPool: [
          { total_visits: 7, last_visit_date: '2026-12-05' },
          { total_visits: 2, last_visit_date: '2026-12-01' },
        ],
        topCustomers: [
          Object.assign(
            {
              visits_in_period: 5,
              total_visits: 7,
              redemptions_delivered: 2,
              active_stamps: 3,
              avg_spend_cents: 1850000,
              last_visit_date: '2026-12-05',
            },
            {
              customer_id: 'u-1',
              email: 'secreto@test.invalid',
              name: 'Juan Secreto',
            },
          ),
        ],
        cohorts: [
          { cohort_month: '2026-11', month_offset: 0, retained_customers: 4 },
          { cohort_month: '2026-11', month_offset: 1, retained_customers: 2 },
        ],
      }),
    });

    const logger = { info: vi.fn() };
    const service = createMerchantAnalyticsService({
      repository,
      now: () => clock,
      logger,
    });

    const customers = await service.getCustomers(merchantId, defaultQuery);
    expect(customers.summary).toMatchObject({
      uniqueCustomers: 2,
      newCustomers: 1,
      returningCustomers: 1,
      returningRatePct: 50,
    });
    expect(customers.topCustomers).toEqual([
      {
        rank: 1,
        anonymousLabel: 'Cliente #1',
        visitsInPeriod: 5,
        totalVisits: 7,
        redemptionsDelivered: 2,
        activeStamps: 3,
        avgSpendCents: 1850000,
        lastVisitDate: '2026-12-05',
        segment: 'frequent',
      },
    ]);
    expect(Object.keys(customers.topCustomers[0]!)).not.toContain('customerId');
    expect(Object.keys(customers.topCustomers[0]!)).not.toContain('email');
    expect(Object.keys(customers.topCustomers[0]!)).not.toContain('name');
    expect(JSON.stringify(customers)).not.toContain('u-1');
    expect(JSON.stringify(customers)).not.toContain('secreto@test.invalid');
    expect(JSON.stringify(customers)).not.toContain('Juan Secreto');

    const exported = await service.exportReport(merchantId, {
      ...defaultQuery,
      format: 'csv',
      section: 'customers',
    });
    expect(exported.body).toContain('Cliente #1');
    expect(exported.body).not.toContain('u-1');
    expect(logger.info).toHaveBeenCalledOnce();
  });

  it('rn23 y rn42 abrevia el personal, oculta dados de baja y pasa redactionVersion vigente en diagnóstico', async () => {
    const getDiagnosisData = vi.fn().mockResolvedValue({
      summary: {
        review_count: 1,
        overall_avg: 5,
        would_return_sample: 1,
        would_return_true: 1,
        food_avg: 5,
        food_count: 1,
        service_avg: 4,
        service_count: 1,
        ambience_avg: null,
        ambience_count: 0,
        cleanliness_avg: null,
        cleanliness_count: 0,
        value_avg: null,
        value_count: 0,
      },
      scoreDistribution: [{ score: 5, count: 1 }],
      waitTimeImpact: [],
      byMealTime: [],
      byServiceMode: [],
      byOccasion: [],
      spendDistribution: {
        sample_size: 1,
        p25_cents: 1200000,
        median_cents: 1200000,
        p75_cents: 1200000,
        avg_cents: 1200000,
      },
      topTags: [],
      menuItems: [],
      customMenuItemMentions: [{ name_redacted: 'Torta de [nombre]', count: 1, avg_score: 5 }],
      ownerReplies: { published_reviews: 1, replied_count: 1, median_reply_hours: 3.5 },
    });

    const getOperationsData = vi.fn().mockResolvedValue({
      openingHours: [],
      heatmapCounts: [],
      methodCounts: [{ method: 'customer_shows', count: 4 }],
      staffVisits: [
        {
          staff_id: 'staff-1',
          staff_name: 'Carlos Gómez',
          deactivated_at: null,
          visits_confirmed: 4,
        },
        {
          staff_id: 'staff-2',
          staff_name: 'María Privada',
          deactivated_at: new Date('2026-12-01T00:00:00Z'),
          visits_confirmed: 1,
        },
      ],
      staffRedemptions: [],
      voidedTotalAll: 4,
      voidedCount: 0,
      voidReasons: [],
    });

    const service = createMerchantAnalyticsService({
      repository: makeRepository({ getDiagnosisData, getOperationsData }),
      now: () => clock,
      redactionVersion: 7,
    });

    const ops = await service.getOperations(merchantId, defaultQuery);
    expect(ops.byStaff).toEqual([
      {
        staffId: 'staff-1',
        staffShortName: 'Carlos G.',
        visitsConfirmed: 4,
        redemptionsDelivered: 0,
      },
      {
        staffId: 'staff-2',
        staffShortName: 'Usuario dado de baja',
        visitsConfirmed: 1,
        redemptionsDelivered: 0,
      },
    ]);

    const diag = await service.getDiagnosis(merchantId, defaultQuery);
    expect(getDiagnosisData).toHaveBeenCalledWith(
      merchantId,
      expect.any(Object),
      expect.any(Object),
      'America/Argentina/Buenos_Aires',
      7,
    );
    expect(diag.customMenuItemMentions).toEqual([
      { nameRedacted: 'Torta de [nombre]', count: 1, avgScore: 5 },
    ]);
  });

  it('devuelve un overview válido según merchantAnalyticsOverviewResponseSchema', async () => {
    const service = createMerchantAnalyticsService({
      repository: makeRepository({
        getOverviewData: vi.fn().mockResolvedValue({
          cumulativeScoreSum: 5,
          cumulativeReviewCount: 1,
          totalFavorites: 0,
          stampsExpiring30d: 1,
          savedTargets: [],
          current: {
            dailyVisits: [{ date: '2026-12-05', count: 1 }],
            dailyRedemptions: [{ date: '2026-12-05', count: 1 }],
            dailyReviews: [{ date: '2026-12-05', count: 1 }],
            visitsTotal: 1,
            uniqueCustomers: 1,
            newCustomers: 1,
            returningCustomers: 0,
            redemptionsDelivered: 1,
            redemptionsRequested: 1,
            redemptionsExpired: 0,
            reviewCount: 1,
            scoreSum: 5,
            wouldReturnSample: 0,
            wouldReturnTrue: 0,
            lowRatingCount: 0,
            repliedCount: 0,
            reviewedVisits: 1,
            totalVisitsIncludingVoided: 2,
            voidedVisits: 1,
            newFavorites: 0,
            stampsIssued: 1,
            stampsRedeemed: 0,
          },
          previous: {
            dailyVisits: [],
            dailyRedemptions: [],
            dailyReviews: [],
            visitsTotal: 0,
            uniqueCustomers: 0,
            newCustomers: 0,
            returningCustomers: 0,
            redemptionsDelivered: 0,
            redemptionsRequested: 0,
            redemptionsExpired: 0,
            reviewCount: 0,
            scoreSum: 0,
            wouldReturnSample: 0,
            wouldReturnTrue: 0,
            lowRatingCount: 0,
            repliedCount: 0,
            reviewedVisits: 0,
            totalVisitsIncludingVoided: 0,
            voidedVisits: 0,
            newFavorites: 0,
            stampsIssued: 0,
            stampsRedeemed: 0,
          },
        }),
      }),
      now: () => clock,
    });

    const overview = await service.getOverview(merchantId, defaultQuery);
    expect(() => merchantAnalyticsOverviewResponseSchema.parse(overview)).not.toThrow();
  });

  it('rn06 y rn07 calcula tasas de sellos, embudo de canjes y valor estimado de recompensas en getLoyalty', async () => {
    const missingService = createMerchantAnalyticsService({
      repository: makeRepository(),
      now: () => clock,
    });
    await expect(missingService.getLoyalty(merchantId, defaultQuery)).rejects.toBeInstanceOf(
      MerchantMetricsNotFoundError,
    );

    const service = createMerchantAnalyticsService({
      repository: makeRepository({
        getLoyaltyData: vi.fn().mockResolvedValue({
          expirationDays: 180,
          stamps: {
            issued_in_period: 20,
            redeemed_in_period: 5,
            expired_in_period: 2,
            voided_in_period: 1,
            active_balance: 40,
            expiring_in_30d: 6,
          },
          funnel: {
            requested: 4,
            delivered: 2,
            expired: 1,
            cancelled: 1,
            median_delivery_minutes: 4.26,
          },
          rewards: [
            {
              reward_id: '00000000-0000-4000-8000-000000000010',
              reward_name: 'Espresso gratis',
              menu_item_name: 'Espresso',
              stamp_cost: 5,
              active: true,
              delivered_count: 2,
              price_cents: 350000,
            },
          ],
        }),
      }),
      now: () => clock,
    });

    const loyalty = await service.getLoyalty(merchantId, defaultQuery);
    expect(loyalty.stamps).toMatchObject({
      issuedInPeriod: 20,
      redeemedInPeriod: 5,
      expiredInPeriod: 2,
      voidedInPeriod: 1,
      redemptionRatePct: 25,
      expirationRatePct: 10,
      activeBalance: 40,
      expiringIn30d: 6,
    });
    expect(loyalty.redemptionFunnel).toEqual({
      requested: 4,
      delivered: 2,
      expired: 1,
      cancelled: 1,
      deliveryRatePct: 50,
      expirationRatePct: 25,
      medianDeliveryMinutes: 4.3,
    });
    expect(loyalty.rewardsRanking[0]?.estimatedMenuValueCents).toBe(700000);
  });

  it('rn24 devuelve 404 de dominio si el comercio no existe y mezcla metas propias con defaults en getGoals y upsertGoals', async () => {
    const missingService = createMerchantAnalyticsService({
      repository: makeRepository(),
      now: () => clock,
    });
    await expect(missingService.getGoals(merchantId)).rejects.toBeInstanceOf(
      MerchantMetricsNotFoundError,
    );
    await expect(
      missingService.upsertGoals(merchantId, 'owner-1', {
        targets: [{ metricKey: 'visits_total', targetValue: 200, periodKind: 'quarterly' }],
      }),
    ).rejects.toBeInstanceOf(MerchantMetricsNotFoundError);

    const updatedAt = new Date('2026-12-06T12:00:00.000Z');
    const savedRows = [
      {
        metricKey: 'visits_total' as const,
        targetValue: 200,
        periodKind: 'quarterly' as const,
        updatedAt,
      },
    ];
    const service = createMerchantAnalyticsService({
      repository: makeRepository({
        getGoals: vi.fn().mockResolvedValue(savedRows),
        upsertGoals: vi.fn().mockResolvedValue(savedRows),
      }),
      now: () => clock,
    });

    const goals = await service.getGoals(merchantId);
    expect(goals.targets).toHaveLength(6);
    expect(goals.targets.find((t) => t.metricKey === 'visits_total')).toEqual({
      metricKey: 'visits_total',
      targetValue: 200,
      periodKind: 'quarterly',
      isCustomTarget: true,
      updatedAt: updatedAt.toISOString(),
    });
    expect(goals.targets.find((t) => t.metricKey === 'average_score')).toMatchObject({
      isCustomTarget: false,
      updatedAt: null,
    });

    const upserted = await service.upsertGoals(merchantId, 'owner-1', {
      targets: [{ metricKey: 'visits_total', targetValue: 200, periodKind: 'quarterly' }],
    });
    expect(upserted.targets.find((t) => t.metricKey === 'visits_total')?.targetValue).toBe(200);
  });

  it('cubre ramas de diagnóstico (topMenuItems, alertMenuItems, WAIT_TIME_ORDER), operaciones (merge staff) y exportReport JSON/CSV', async () => {
    const overviewData = {
      cumulativeScoreSum: 18,
      cumulativeReviewCount: 4,
      totalFavorites: 3,
      stampsExpiring30d: 0,
      savedTargets: [],
      current: {
        dailyVisits: [{ date: '2026-12-05', count: 2 }],
        dailyRedemptions: [],
        dailyReviews: [],
        visitsTotal: 2,
        uniqueCustomers: 1,
        newCustomers: 1,
        returningCustomers: 0,
        redemptionsDelivered: 0,
        redemptionsRequested: 0,
        redemptionsExpired: 0,
        reviewCount: 0,
        scoreSum: 0,
        wouldReturnSample: 0,
        wouldReturnTrue: 0,
        lowRatingCount: 0,
        repliedCount: 0,
        reviewedVisits: 0,
        totalVisitsIncludingVoided: 2,
        voidedVisits: 0,
        newFavorites: 1,
        stampsIssued: 2,
        stampsRedeemed: 0,
      },
      previous: null,
    };
    const operationsData = {
      openingHours: [{ dayOfWeek: 6, opensAt: '09:00', closesAt: '16:00' }],
      heatmapCounts: [
        { dayOfWeek: 6, hour: 10, visits: 9 },
        { dayOfWeek: 6, hour: 11, visits: 8 },
        { dayOfWeek: 6, hour: 12, visits: 7 },
        { dayOfWeek: 6, hour: 13, visits: 6 },
        { dayOfWeek: 6, hour: 14, visits: 5 },
        { dayOfWeek: 6, hour: 15, visits: 1 },
      ],
      methodCounts: [
        { method: 'customer_shows' as const, count: 2 },
        { method: 'customer_scans' as const, count: 3 },
      ],
      staffVisits: [
        {
          staff_id: 'staff-1',
          staff_name: 'Carlos Gómez',
          deactivated_at: null,
          visits_confirmed: 3,
        },
      ],
      staffRedemptions: [
        {
          staff_id: 'staff-1',
          staff_name: 'Carlos Gómez',
          deactivated_at: null,
          redemptions_delivered: 2,
        },
        {
          staff_id: 'staff-3',
          staff_name: 'Ana Ruiz',
          deactivated_at: null,
          redemptions_delivered: 4,
        },
      ],
      voidedTotalAll: 0,
      voidedCount: 0,
      voidReasons: [],
    };
    const customersData = {
      periodCustomers: [],
      rfmPool: [],
      topCustomers: [],
      cohorts: [{ cohort_month: '2026-10', month_offset: 1, retained_customers: 2 }],
    };
    const loyaltyData = {
      expirationDays: 180,
      stamps: {
        issued_in_period: 0,
        redeemed_in_period: 0,
        expired_in_period: 0,
        voided_in_period: 0,
        active_balance: 0,
        expiring_in_30d: 0,
      },
      funnel: {
        requested: 0,
        delivered: 0,
        expired: 0,
        cancelled: 0,
        median_delivery_minutes: null,
      },
      rewards: [],
    };
    const diagnosisData = {
      summary: {
        review_count: 2,
        overall_avg: 3.5,
        would_return_sample: 2,
        would_return_true: 1,
        food_avg: 4,
        food_count: 2,
        service_avg: 3,
        service_count: 2,
        ambience_avg: null,
        ambience_count: 0,
        cleanliness_avg: null,
        cleanliness_count: 0,
        value_avg: null,
        value_count: 0,
      },
      scoreDistribution: [{ score: 4, count: 1 }],
      waitTimeImpact: [
        {
          wait_time: 'over_40' as const,
          count: 1,
          avg_overall: 2,
          would_return_sample: 1,
          would_return_true: 0,
        },
        {
          wait_time: 'under_10' as const,
          count: 1,
          avg_overall: 5,
          would_return_sample: 1,
          would_return_true: 1,
        },
      ],
      byMealTime: [],
      byServiceMode: [],
      byOccasion: [],
      spendDistribution: {
        sample_size: 0,
        p25_cents: null,
        median_cents: null,
        p75_cents: null,
        avg_cents: null,
      },
      topTags: [],
      menuItems: [
        {
          menu_item_id: '00000000-0000-4000-8000-000000000001',
          name: 'Espresso',
          category_name: 'Cafés',
          review_count: 5,
          avg_score: 4.8,
          recommend_count: 5,
          is_archived: false,
        },
        {
          menu_item_id: '00000000-0000-4000-8000-000000000002',
          name: 'Tostado',
          category_name: 'Salados',
          review_count: 4,
          avg_score: 3.2,
          recommend_count: 3,
          is_archived: false,
        },
        {
          menu_item_id: '00000000-0000-4000-8000-000000000003',
          name: 'Licuado',
          category_name: 'Bebidas',
          review_count: 2,
          avg_score: 3.8,
          recommend_count: 1,
          is_archived: true,
        },
      ],
      customMenuItemMentions: [],
      ownerReplies: { published_reviews: 0, replied_count: 0, median_reply_hours: null },
    };

    const logger = { info: vi.fn() };
    const service = createMerchantAnalyticsService({
      repository: makeRepository({
        getOverviewData: vi.fn().mockResolvedValue(overviewData),
        getOperationsData: vi.fn().mockResolvedValue(operationsData),
        getCustomersData: vi.fn().mockResolvedValue(customersData),
        getLoyaltyData: vi.fn().mockResolvedValue(loyaltyData),
        getDiagnosisData: vi.fn().mockResolvedValue(diagnosisData),
      }),
      now: () => clock,
      logger,
    });

    const ov = await service.getOverview(merchantId, {
      ...defaultQuery,
      compare: 'none',
      granularity: 'week',
    });
    expect(ov.meta.previousPeriod).toBeNull();
    expect(ov.kpis.cumulativeAverageScore).toEqual({ value: 4.5, reviewCount: 4, isNew: false });

    const ops = await service.getOperations(merchantId, defaultQuery);
    expect(ops.peakSlots).toHaveLength(5);
    expect(ops.byMethod).toEqual({ customerShows: 2, customerScans: 3 });
    expect(ops.byStaff).toEqual([
      {
        staffId: 'staff-1',
        staffShortName: 'Carlos G.',
        visitsConfirmed: 3,
        redemptionsDelivered: 2,
      },
      { staffId: 'staff-3', staffShortName: 'Ana R.', visitsConfirmed: 0, redemptionsDelivered: 4 },
    ]);

    const cust = await service.getCustomers(merchantId, defaultQuery);
    expect(cust.summary.returningRatePct).toBeNull();
    expect(cust.cohorts).toEqual([
      {
        cohortMonth: '2026-10',
        cohortSize: 0,
        retention: [{ monthOffset: 1, retainedCustomers: 2, retentionPct: 100 }],
      },
    ]);

    const diag = await service.getDiagnosis(merchantId, defaultQuery);
    expect(diag.scoreDistribution).toHaveLength(5);
    expect(diag.waitTimeImpact.map((w) => w.waitTime)).toEqual(['under_10', 'over_40']);
    expect(diag.topMenuItems[0]?.name).toBe('Espresso');
    expect(diag.alertMenuItems.map((m) => m.name)).toEqual(['Tostado', 'Licuado']);
    expect(diag.ownerReplies.replyRatePct).toBeNull();

    for (const section of [
      'overview',
      'operations',
      'customers',
      'loyalty',
      'diagnosis',
    ] as const) {
      const csv = await service.exportReport(merchantId, {
        ...defaultQuery,
        format: 'csv',
        section,
      });
      expect(csv.contentType).toContain('text/csv');
      const json = await service.exportReport(merchantId, {
        ...defaultQuery,
        format: 'json',
        section,
      });
      expect(json.contentType).toContain('application/json');
      expect(JSON.parse(json.body)).toMatchObject({ section });
    }
    expect(logger.info).toHaveBeenCalledTimes(10);
  });
});
