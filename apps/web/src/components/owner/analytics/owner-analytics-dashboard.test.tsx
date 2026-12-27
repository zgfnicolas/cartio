import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { useEffect, useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../../test/axe';
import { server } from '../../../../test/msw-server';
import { apiUrl, createTab, renderWithSession } from '../../../../test/session';
import { OwnerAnalyticsDashboard } from './owner-analytics-dashboard';

let currentSearchParams = new URLSearchParams();
let triggerRerender: (() => void) | null = null;

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: (url: string) => {
      const query = url.includes('?') ? url.slice(url.indexOf('?') + 1) : '';
      currentSearchParams = new URLSearchParams(query);
      triggerRerender?.();
    },
  }),
  usePathname: () => '/panel/00000000-0000-4000-8000-000000000001/metricas',
  useSearchParams: () => currentSearchParams,
}));

const merchantId = '00000000-0000-4000-8000-000000000001';
const baseMetricsPath = apiUrl(`/merchants/${merchantId}/metrics`);

const meta = {
  generatedAt: '2026-12-26T18:00:00.000Z',
  timeZone: 'America/Argentina/Buenos_Aires',
  period: { from: '2026-11-27', to: '2026-12-26', days: 30 },
  previousPeriod: { from: '2026-10-28', to: '2026-11-26', days: 30 },
  granularity: 'day' as const,
  appliedFilters: {
    preset: '30d' as const,
    compare: 'previous_period' as const,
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

const kpi = (metricId: string, value: number | null, previousValue: number | null = null) => ({
  metricId,
  value,
  previousValue,
  delta: value !== null && previousValue !== null ? value - previousValue : null,
  deltaPct:
    value !== null && previousValue !== null && previousValue > 0
      ? Number((((value - previousValue) / previousValue) * 100).toFixed(1))
      : null,
});

const overviewFixture = {
  meta,
  kpis: {
    visitsTotal: kpi('visits_total', 120, 100),
    uniqueCustomers: kpi('unique_customers', 80, 70),
    returningRatePct: kpi('returning_rate_pct', 45, 40),
    redemptionsDelivered: kpi('redemptions_delivered', 18, 12),
    periodAverageScore: kpi('average_score', 4.6, 4.4),
    cumulativeAverageScore: { value: 4.5, reviewCount: 25, isNew: false },
    wouldReturnRatePct: kpi('would_return_rate_pct', 92, 88),
    newFavorites: kpi('new_favorites', 14, 10),
    totalFavorites: 60,
    reviewConversionPct: kpi('review_conversion_pct', 22, 18),
    reviewReplyRatePct: kpi('review_reply_rate_pct', 85, 70),
  },
  okrs: [
    {
      metricKey: 'visits_total',
      objective: 'Crecer en demanda',
      label: 'Visitas válidas',
      currentValue: 120,
      targetValue: 100,
      periodKind: 'monthly',
      progressPct: 120,
      status: 'achieved',
      isCustomTarget: false,
    },
    {
      metricKey: 'returning_rate_pct',
      objective: 'Retener y fidelizar',
      label: 'Tasa de clientes recurrentes',
      currentValue: 45,
      targetValue: 50,
      periodKind: 'monthly',
      progressPct: 90,
      status: 'on_track',
      isCustomTarget: true,
    },
    {
      metricKey: 'redemption_rate_pct',
      objective: 'Retener y fidelizar',
      label: 'Tasa de canje de sellos',
      currentValue: 20,
      targetValue: 35,
      periodKind: 'monthly',
      progressPct: 57.1,
      status: 'at_risk',
      isCustomTarget: false,
    },
    {
      metricKey: 'average_score',
      objective: 'Elevar la experiencia',
      label: 'Puntuación del período',
      currentValue: 4.6,
      targetValue: 4.5,
      periodKind: 'monthly',
      progressPct: 102.2,
      status: 'achieved',
      isCustomTarget: false,
    },
    {
      metricKey: 'review_reply_rate_pct',
      objective: 'Elevar la experiencia',
      label: 'Tasa de respuesta a reseñas',
      currentValue: 85,
      targetValue: 80,
      periodKind: 'monthly',
      progressPct: 106.3,
      status: 'achieved',
      isCustomTarget: false,
    },
    {
      metricKey: 'review_conversion_pct',
      objective: 'Elevar la experiencia',
      label: 'Conversión visita a reseña',
      currentValue: 22,
      targetValue: 25,
      periodKind: 'monthly',
      progressPct: 88,
      status: 'on_track',
      isCustomTarget: false,
    },
  ],
  guardrails: {
    voidedVisitRatePct: kpi('voided_visit_rate_pct', 1.5, 2.0),
    lowRatingRatePct: kpi('low_rating_rate_pct', 4.0, 5.0),
    expiredRedemptionRatePct: kpi('expired_redemption_rate_pct', 8.0, 10.0),
    stampsExpiring30d: 19,
  },
  series: [
    {
      bucket: '2026-12-25',
      label: '12-25',
      visits: 12,
      previousVisits: 10,
      redemptions: 2,
      reviews: 1,
      isAnomaly: false,
      anomalyDirection: null,
      anomalyZScore: null,
    },
    {
      bucket: '2026-12-26',
      label: '12-26',
      visits: 35,
      previousVisits: 11,
      redemptions: 4,
      reviews: 3,
      isAnomaly: true,
      anomalyDirection: 'high',
      anomalyZScore: 4.1,
    },
  ],
  anomalies: [
    {
      date: '2026-12-26',
      visits: 35,
      expectedMedian: 11,
      zScore: 4.1,
      direction: 'high',
      deviationPct: 218.2,
    },
  ],
};

const customersFixture = {
  meta,
  summary: {
    uniqueCustomers: 80,
    newCustomers: 44,
    returningCustomers: 36,
    returningRatePct: 45,
    avgVisitsPerCustomer: 1.5,
    medianVisitsPerCustomer: 1,
  },
  rfmSegments: [
    { segment: 'frequent', count: 20, sharePct: 25 },
    { segment: 'growing', count: 35, sharePct: 43.8 },
    { segment: 'at_risk', count: 15, sharePct: 18.8 },
    { segment: 'dormant', count: 10, sharePct: 12.5 },
  ],
  cohorts: [
    {
      cohortMonth: '2026-11',
      cohortSize: 30,
      retention: [
        { monthOffset: 0, retainedCustomers: 30, retentionPct: 100 },
        { monthOffset: 1, retainedCustomers: 12, retentionPct: 40 },
      ],
    },
  ],
  topCustomers: [
    {
      rank: 1,
      anonymousLabel: 'Cliente #1',
      visitsInPeriod: 8,
      totalVisits: 14,
      redemptionsDelivered: 2,
      activeStamps: 4,
      avgSpendCents: 1400000,
      lastVisitDate: '2026-12-26',
      segment: 'frequent',
    },
  ],
};

const operationsFixture = {
  meta,
  heatmap: [{ dayOfWeek: 6, hour: 20, visits: 8, isOpen: true }],
  byDayOfWeek: Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    visits: dayOfWeek === 6 ? 8 : 0,
    sharePct: dayOfWeek === 6 ? 100 : 0,
  })),
  peakSlots: [{ dayOfWeek: 6, hour: 20, visits: 8 }],
  idleOpenSlots: [],
  byMethod: { customerShows: 5, customerScans: 3 },
  byStaff: [
    {
      staffId: '00000000-0000-4000-8000-000000000099',
      staffShortName: 'Carla I.',
      visitsConfirmed: 8,
      redemptionsDelivered: 2,
    },
  ],
  voidedSummary: { voidedCount: 0, voidedRatePct: 0, topReasons: [] },
};

const loyaltyFixture = {
  meta,
  program: { expirationDays: 180 },
  stamps: {
    issuedInPeriod: 20,
    redeemedInPeriod: 8,
    expiredInPeriod: 1,
    voidedInPeriod: 0,
    redemptionRatePct: 40,
    expirationRatePct: 5,
    activeBalance: 45,
    expiringIn30d: 19,
  },
  redemptionFunnel: {
    requested: 5,
    delivered: 4,
    expired: 1,
    cancelled: 0,
    deliveryRatePct: 80,
    expirationRatePct: 20,
    medianDeliveryMinutes: 3.5,
  },
  rewardsRanking: [],
};

const diagnosisFixture = {
  meta,
  reviewCount: 4,
  overallAverage: 4.6,
  wouldReturnRatePct: 92,
  wouldReturnSampleSize: 4,
  scoreDistribution: [5, 4, 3, 2, 1].map((score) => ({
    score,
    count: score === 5 ? 3 : score === 4 ? 1 : 0,
    sharePct: score === 5 ? 75 : score === 4 ? 25 : 0,
  })),
  aspects: [
    { aspect: 'food', average: 4.8, count: 4 },
    { aspect: 'service', average: 4.5, count: 4 },
    { aspect: 'ambience', average: 4.4, count: 4 },
    { aspect: 'cleanliness', average: 4.7, count: 4 },
    { aspect: 'value_for_money', average: 4.2, count: 4 },
  ],
  waitTimeImpact: [],
  byMealTime: [],
  byServiceMode: [],
  byOccasion: [],
  spendDistribution: {
    sampleSize: 4,
    medianCents: 1400000,
    p25Cents: 1100000,
    p75Cents: 1700000,
    avgCents: 1400000,
  },
  topTags: [],
  topMenuItems: [],
  alertMenuItems: [],
  customMenuItemMentions: [],
  ownerReplies: {
    publishedReviews: 4,
    repliedCount: 3,
    unansweredCount: 1,
    replyRatePct: 75,
    medianReplyHours: 2.5,
  },
};

function Harness() {
  const [, setTick] = useState(0);
  useEffect(() => {
    triggerRerender = () => setTick((t) => t + 1);
    return () => {
      triggerRerender = null;
    };
  }, []);
  return (
    <main>
      <h1>Métricas y visitas</h1>
      <OwnerAnalyticsDashboard merchantId={merchantId} />
    </main>
  );
}

beforeEach(() => {
  currentSearchParams = new URLSearchParams();
  server.use(
    http.get(apiUrl(`/merchants/${merchantId}/staff`), () =>
      HttpResponse.json({
        staff: [
          {
            userId: '00000000-0000-4000-8000-000000000099',
            name: 'Carla I.',
            email: 'c@test.local',
            since: '2026-01-01T00:00:00.000Z',
          },
        ],
        lookupsRemaining: 19,
      }),
    ),
    http.get(apiUrl(`/merchants/${merchantId}/menu/management`), () =>
      HttpResponse.json({
        merchantId,
        categories: [
          { id: '00000000-0000-4000-8000-000000000088', name: 'Cafés', sortOrder: 0, items: [] },
        ],
      }),
    ),
    http.get(`${baseMetricsPath}/overview`, () => HttpResponse.json(overviewFixture)),
    http.get(`${baseMetricsPath}/operations`, () => HttpResponse.json(operationsFixture)),
    http.get(`${baseMetricsPath}/customers`, () => HttpResponse.json(customersFixture)),
    http.get(`${baseMetricsPath}/loyalty`, () => HttpResponse.json(loyaltyFixture)),
    http.get(`${baseMetricsPath}/diagnosis`, () => HttpResponse.json(diagnosisFixture)),
  );
});

describe('tablero ampliado de métricas del comercio', () => {
  it('renderiza KPIs, OKRs, anomalías y gráfico sin violaciones de accesibilidad', async () => {
    const tab = createTab();
    tab.session.setAccessToken('token-owner');
    tab.hint.set();
    const { container } = renderWithSession(<Harness />, tab);

    const visitsHeading = await screen.findByRole('heading', { name: 'Visitas válidas' });
    expect(visitsHeading.parentElement?.parentElement?.textContent).toContain('120');
    expect(screen.getByText(/Días atípicos detectados/)).toBeTruthy();
    expect(screen.getByText('Objetivos y resultados clave (OKRs)')).toBeTruthy();
    expect(screen.getByRole('img', { name: /Evolución de Visitas/ })).toBeTruthy();

    await expectNoAxeViolations(container);
  });

  it('cambia a Clientes bajo demanda mostrando solo alias anónimos y permite editar metas OKR', async () => {
    let sentTargets: { metricKey: string; targetValue: number; periodKind: string }[] = [];
    const putGoals = vi.fn(async ({ request }: { request: Request }) => {
      const body = (await request.json()) as {
        targets: { metricKey: string; targetValue: number; periodKind: string }[];
      };
      sentTargets = body.targets;
      return HttpResponse.json({
        targets: overviewFixture.okrs.map((o) => ({
          metricKey: o.metricKey,
          targetValue: o.metricKey === 'visits_total' ? 200 : o.targetValue,
          periodKind: o.periodKind,
          isCustomTarget: true,
          updatedAt: '2026-12-26T18:05:00.000Z',
        })),
      });
    });
    server.use(http.put(`${baseMetricsPath}/goals`, putGoals));

    const tab = createTab();
    tab.session.setAccessToken('token-owner');
    tab.hint.set();
    const user = userEvent.setup();
    renderWithSession(<Harness />, tab);

    await screen.findByText('Objetivos y resultados clave (OKRs)');

    // Editar metas OKR y verificar que se envió exactamente 200 para visits_total
    await user.click(screen.getByRole('button', { name: /Editar metas OKR/ }));
    const dialog = within(screen.getByRole('dialog'));
    const visitsInput = dialog.getByLabelText('Visitas válidas');
    await user.clear(visitsInput);
    await user.type(visitsInput, '200');
    await user.click(dialog.getByRole('button', { name: 'Guardar metas' }));
    await waitFor(() => expect(putGoals).toHaveBeenCalledOnce());
    expect(sentTargets).toHaveLength(6);
    expect(sentTargets.find((t) => t.metricKey === 'visits_total')).toEqual({
      metricKey: 'visits_total',
      targetValue: 200,
      periodKind: 'monthly',
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Cambiar a las demás pestañas bajo demanda
    await user.click(screen.getByRole('tab', { name: 'Clientes' }));
    expect(await screen.findByRole('rowheader', { name: 'Cliente #1' })).toBeTruthy();
    expect(screen.getByText(/Privacidad protegida:/)).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Horarios y caja' }));
    expect(await screen.findByText(/Mapa de calor por día y hora/)).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Fidelización' }));
    expect(await screen.findByText('Flujo de sellos en el período')).toBeTruthy();

    await user.click(screen.getByRole('tab', { name: 'Menú y diagnóstico' }));
    expect(await screen.findByText('Radar de aspectos de experiencia')).toBeTruthy();
  });

  it('carga staff y menú recién al abrir filtros avanzados, usa fecha de Argentina en custom y permite reintentar ante error', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-06T02:30:00Z'));

    let staffCalls = 0;
    let menuCalls = 0;
    let overviewCalls = 0;
    server.use(
      http.get(apiUrl(`/merchants/${merchantId}/staff`), () => {
        staffCalls += 1;
        return HttpResponse.json({ staff: [], lookupsRemaining: 20 });
      }),
      http.get(apiUrl(`/merchants/${merchantId}/menu/management`), () => {
        menuCalls += 1;
        return HttpResponse.json({ merchantId, categories: [] });
      }),
      http.get(`${baseMetricsPath}/overview`, () => {
        overviewCalls += 1;
        if (overviewCalls === 1) {
          return HttpResponse.json(
            {
              type: 'about:blank',
              title: 'Error temporal',
              status: 500,
              code: 'internal_error',
            },
            { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
          );
        }
        return HttpResponse.json(overviewFixture);
      }),
    );

    try {
      const tab = createTab();
      tab.session.setAccessToken('token-owner');
      tab.hint.set();
      const user = userEvent.setup();
      renderWithSession(<Harness />, tab);

      expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeTruthy();
      expect(staffCalls).toBe(0);
      expect(menuCalls).toBe(0);

      await user.click(screen.getByRole('button', { name: 'Reintentar' }));
      expect(await screen.findByText('Objetivos y resultados clave (OKRs)')).toBeTruthy();

      await user.click(screen.getByRole('button', { name: /Filtros avanzados/ }));
      await waitFor(() => {
        expect(staffCalls).toBeGreaterThanOrEqual(1);
        expect(menuCalls).toBeGreaterThanOrEqual(1);
      });

      await user.click(screen.getByRole('button', { name: 'Personalizado' }));
      expect(currentSearchParams.get('from')).toBe('2026-12-05');
      expect(currentSearchParams.get('to')).toBe('2026-12-05');
    } finally {
      vi.useRealTimers();
    }
  });

  it('prepara la vista de impresión completa con las 5 secciones, cierra el modal, llama window.print y limpia en afterprint', async () => {
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback: FrameRequestCallback) => {
        callback(0);
        return 1;
      });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    try {
      const tab = createTab();
      tab.session.setAccessToken('token-owner');
      tab.hint.set();
      const user = userEvent.setup();
      renderWithSession(<Harness />, tab);

      await screen.findByText('Objetivos y resultados clave (OKRs)');

      await user.click(screen.getByRole('button', { name: /Exportar informe/ }));
      const dialog = within(screen.getByRole('dialog'));
      await user.click(dialog.getByRole('button', { name: /Imprimir \/ Guardar PDF/ }));

      await waitFor(() => expect(printSpy).toHaveBeenCalledOnce());
      expect(screen.queryByRole('dialog')).toBeNull();

      const printReport = within(screen.getByTestId('analytics-print-report'));
      expect(printReport.getByText(/Informe analítico ·/)).toBeTruthy();
      expect(printReport.getByText('1. Resumen, KPIs y OKRs')).toBeTruthy();
      expect(printReport.getByText('2. Horarios 7×24 y operación de caja')).toBeTruthy();
      expect(printReport.getByText('3. Clientes anónimos, RFM y cohortes')).toBeTruthy();
      expect(printReport.getByText('4. Programa de sellos y recompensas')).toBeTruthy();
      expect(printReport.getByText('5. Diagnóstico de reseñas, gasto y platos')).toBeTruthy();
      expect(printReport.getByRole('rowheader', { name: 'Cliente #1' })).toBeTruthy();

      window.dispatchEvent(new Event('afterprint'));
      await waitFor(() => expect(screen.queryByTestId('analytics-print-report')).toBeNull());
    } finally {
      rafSpy.mockRestore();
      printSpy.mockRestore();
    }
  });
});
