import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectNoAxeViolations } from '../../../../test/axe';
import { server } from '../../../../test/msw-server';
import { apiUrl, createTab, renderWithSession } from '../../../../test/session';
import { DEFAULT_ANALYTICS_FILTERS } from '@/lib/owner/analytics-filters';
import { AnalyticsExportMenu } from './analytics-export-menu';

const writeXlsxSpy = vi.fn<
  (
    sheets: { sheet: string; data: unknown[][] }[],
    options?: unknown,
  ) => { toBlob: () => Promise<Blob> }
>(() => ({
  toBlob: () =>
    Promise.resolve(
      new Blob(['xlsx-bytes'], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ),
}));

vi.mock('write-excel-file/browser', () => ({
  default: writeXlsxSpy,
}));

const merchantId = '00000000-0000-4000-8000-000000000001';
const baseMetricsPath = apiUrl(`/merchants/${merchantId}/metrics`);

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

const kpi = (metricId: string, value: number | null) => ({
  metricId,
  value,
  previousValue: null,
  delta: null,
  deltaPct: null,
});

const capturedBlobs: Blob[] = [];

beforeEach(() => {
  writeXlsxSpy.mockClear();
  capturedBlobs.length = 0;
  vi.spyOn(URL, 'createObjectURL').mockImplementation((obj) => {
    if (obj instanceof Blob) {
      capturedBlobs.push(obj);
    }
    return 'blob:mock-export';
  });
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

  server.use(
    http.get(`${baseMetricsPath}/overview`, () =>
      HttpResponse.json({
        meta,
        kpis: {
          visitsTotal: kpi('visits_total', 10),
          uniqueCustomers: kpi('unique_customers', 8),
          returningRatePct: kpi('returning_rate_pct', 50),
          redemptionsDelivered: kpi('redemptions_delivered', 2),
          periodAverageScore: kpi('average_score', 4.5),
          cumulativeAverageScore: { value: 4.5, reviewCount: 4, isNew: false },
          wouldReturnRatePct: kpi('would_return_rate_pct', 100),
          newFavorites: kpi('new_favorites', 1),
          totalFavorites: 10,
          reviewConversionPct: kpi('review_conversion_pct', 20),
          reviewReplyRatePct: kpi('review_reply_rate_pct', 100),
        },
        okrs: [
          {
            metricKey: 'visits_total',
            objective: 'Crecer en demanda',
            label: 'Visitas válidas',
            currentValue: 10,
            targetValue: 100,
            periodKind: 'monthly',
            progressPct: 10,
            status: 'at_risk',
            isCustomTarget: false,
          },
        ],
        guardrails: {
          voidedVisitRatePct: kpi('voided_visit_rate_pct', 0),
          lowRatingRatePct: kpi('low_rating_rate_pct', 0),
          expiredRedemptionRatePct: kpi('expired_redemption_rate_pct', 0),
          stampsExpiring30d: 3,
        },
        series: [
          {
            bucket: '2026-12-26',
            label: '12-26',
            visits: 10,
            previousVisits: null,
            redemptions: 2,
            reviews: 1,
            isAnomaly: true,
            anomalyDirection: 'high',
            anomalyZScore: 4.1,
          },
        ],
        anomalies: [
          {
            date: '2026-12-26',
            visits: 10,
            expectedMedian: 3,
            zScore: 4.1,
            direction: 'high',
            deviationPct: 233.3,
          },
        ],
      }),
    ),
    http.get(`${baseMetricsPath}/operations`, () =>
      HttpResponse.json({
        meta,
        heatmap: [{ dayOfWeek: 6, hour: 20, visits: 5, isOpen: true }],
        byDayOfWeek: Array.from({ length: 7 }, (_, dayOfWeek) => ({
          dayOfWeek,
          visits: dayOfWeek === 6 ? 5 : 0,
          sharePct: dayOfWeek === 6 ? 100 : 0,
        })),
        peakSlots: [{ dayOfWeek: 6, hour: 20, visits: 5 }],
        idleOpenSlots: [{ dayOfWeek: 2, hour: 15, visits: 0 }],
        byMethod: { customerShows: 3, customerScans: 2 },
        byStaff: [
          {
            staffId: '00000000-0000-4000-8000-000000000099',
            staffShortName: 'Carla I.',
            visitsConfirmed: 5,
            redemptionsDelivered: 2,
          },
        ],
        voidedSummary: {
          voidedCount: 1,
          voidedRatePct: 9.1,
          topReasons: [{ reason: 'Carga duplicada', count: 1 }],
        },
      }),
    ),
    http.get(`${baseMetricsPath}/customers`, () =>
      HttpResponse.json({
        meta,
        summary: {
          uniqueCustomers: 8,
          newCustomers: 4,
          returningCustomers: 4,
          returningRatePct: 50,
          avgVisitsPerCustomer: 1.25,
          medianVisitsPerCustomer: 1,
        },
        rfmSegments: [{ segment: 'frequent', count: 2, sharePct: 25 }],
        cohorts: [
          {
            cohortMonth: '2026-11',
            cohortSize: 4,
            retention: [
              { monthOffset: 0, retainedCustomers: 4, retentionPct: 100 },
              { monthOffset: 1, retainedCustomers: 2, retentionPct: 50 },
            ],
          },
        ],
        topCustomers: [
          {
            rank: 1,
            anonymousLabel: 'Cliente #1',
            visitsInPeriod: 4,
            totalVisits: 9,
            redemptionsDelivered: 1,
            activeStamps: 3,
            avgSpendCents: 1500000,
            lastVisitDate: '2026-12-26',
            segment: 'frequent',
          },
        ],
      }),
    ),
    http.get(`${baseMetricsPath}/loyalty`, () =>
      HttpResponse.json({
        meta,
        program: { expirationDays: 180 },
        stamps: {
          issuedInPeriod: 10,
          redeemedInPeriod: 5,
          expiredInPeriod: 0,
          voidedInPeriod: 1,
          redemptionRatePct: 50,
          expirationRatePct: 0,
          activeBalance: 20,
          expiringIn30d: 3,
        },
        redemptionFunnel: {
          requested: 3,
          delivered: 2,
          expired: 0,
          cancelled: 1,
          deliveryRatePct: 66.7,
          expirationRatePct: 0,
          medianDeliveryMinutes: 4.5,
        },
        rewardsRanking: [],
      }),
    ),
    http.get(`${baseMetricsPath}/diagnosis`, () =>
      HttpResponse.json({
        meta,
        reviewCount: 2,
        overallAverage: 4.5,
        wouldReturnRatePct: 100,
        wouldReturnSampleSize: 2,
        scoreDistribution: [5, 4, 3, 2, 1].map((score) => ({
          score,
          count: score === 5 ? 1 : score === 4 ? 1 : 0,
          sharePct: score >= 4 ? 50 : 0,
        })),
        aspects: [
          { aspect: 'food', average: 5, count: 2 },
          { aspect: 'service', average: 4, count: 2 },
          { aspect: 'ambience', average: null, count: 0 },
          { aspect: 'cleanliness', average: null, count: 0 },
          { aspect: 'value_for_money', average: null, count: 0 },
        ],
        waitTimeImpact: [],
        byMealTime: [],
        byServiceMode: [],
        byOccasion: [],
        spendDistribution: {
          sampleSize: 2,
          medianCents: 1500000,
          p25Cents: 1200000,
          p75Cents: 1800000,
          avgCents: 1500000,
        },
        topTags: [],
        topMenuItems: [],
        alertMenuItems: [
          {
            menuItemId: '00000000-0000-4000-8000-000000000055',
            name: 'Tostado frío',
            categoryName: 'Salados',
            reviewCount: 2,
            avgScore: 2.5,
            recommendRatePct: 0,
            isArchived: false,
          },
        ],
        customMenuItemMentions: [{ nameRedacted: 'Chipa casera', count: 2, avgScore: 5 }],
        ownerReplies: {
          publishedReviews: 2,
          repliedCount: 2,
          unansweredCount: 0,
          replyRatePct: 100,
          medianReplyHours: 2,
        },
      }),
    ),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('menú de exportación de informes del comercio', () => {
  it('exporta Excel multi-hoja completo sin PII, JSON completo, CSV/JSON por sección y prepara impresión PDF sin violaciones axe', async () => {
    const exportCalls: string[] = [];
    const onPreparePrintReport = vi.fn();
    server.use(
      http.get(`${baseMetricsPath}/export`, ({ request }) => {
        const url = new URL(request.url);
        const format = url.searchParams.get('format') ?? 'csv';
        const section = url.searchParams.get('section') ?? 'overview';
        exportCalls.push(`${section}:${format}`);
        return new HttpResponse(format === 'csv' ? 'a,b\n1,2\n' : '{"ok":true}', {
          status: 200,
          headers: {
            'Content-Type': format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json',
            'Content-Disposition': `attachment; filename="cartio-${section}.${format}"`,
          },
        });
      }),
    );

    const tab = createTab();
    tab.session.setAccessToken('token-owner');
    tab.hint.set();
    const user = userEvent.setup();
    const { container } = renderWithSession(
      <main>
        <AnalyticsExportMenu
          merchantId={merchantId}
          filters={DEFAULT_ANALYTICS_FILTERS}
          activeTab="customers"
          onPreparePrintReport={onPreparePrintReport}
        />
      </main>,
      tab,
    );

    await user.click(screen.getByRole('button', { name: /Exportar informe/ }));
    const dialog = within(screen.getByRole('dialog'));
    await expectNoAxeViolations(container);

    // Excel (.xlsx) con 6 hojas, cobertura completa y sin PII
    capturedBlobs.length = 0;
    await user.click(dialog.getByRole('button', { name: /Descargar Excel/ }));
    await waitFor(() => expect(writeXlsxSpy).toHaveBeenCalledOnce());
    const sheets = writeXlsxSpy.mock.calls[0]?.[0];
    expect(sheets).toHaveLength(6);
    const serializedSheets = JSON.stringify(sheets);
    const customersSheet = JSON.stringify(sheets?.find((s) => s.sheet === 'Clientes anónimos'));
    expect(serializedSheets).toContain('Cliente #1');
    expect(serializedSheets).toContain('Días atípicos detectados (MAD)');
    expect(serializedSheets).toContain('Distribución por día de la semana');
    expect(serializedSheets).toContain('QR del cliente (caja escanea)');
    expect(serializedSheets).toContain('Carga duplicada');
    expect(serializedSheets).toContain('2026-11');
    expect(serializedSheets).toContain('Mediana visitas / cliente');
    expect(serializedSheets).toContain('Tasa de canje de sellos (%)');
    expect(serializedSheets).toContain('Canjes cancelados');
    expect(serializedSheets).toContain('Distribución de estrellas (1-5)');
    expect(serializedSheets).toContain('P25 (ARS)');
    expect(serializedSheets).toContain('Muestra (reseñas)');
    expect(serializedSheets).toContain('Tostado frío');
    expect(serializedSheets).toContain('Chipa casera');
    expect(customersSheet).not.toContain('00000000-0000-4000-8000-000000000099');
    expect(customersSheet).not.toContain('00000000-0000-4000-8000-000000000055');
    expect(serializedSheets).not.toContain('@');

    // JSON completo con las 5 secciones
    capturedBlobs.length = 0;
    await user.click(dialog.getByRole('button', { name: /Descargar JSON completo/ }));
    await waitFor(() => expect(capturedBlobs).toHaveLength(1));
    const jsonBlob = capturedBlobs[0];
    if (!jsonBlob) throw new Error('No se descargó el archivo JSON completo');
    const parsedFullJson = JSON.parse(await jsonBlob.text()) as {
      schemaVersion: number;
      sections: Record<string, unknown>;
    };
    expect(parsedFullJson.schemaVersion).toBe(1);
    expect(Object.keys(parsedFullJson.sections).sort()).toEqual([
      'customers',
      'diagnosis',
      'loyalty',
      'operations',
      'overview',
    ]);

    // CSV y JSON por sección
    await user.click(dialog.getByRole('button', { name: 'Descargar CSV' }));
    await waitFor(() => expect(exportCalls).toContain('customers:csv'));

    await user.click(dialog.getByRole('button', { name: 'Descargar JSON' }));
    await waitFor(() => expect(exportCalls).toContain('customers:json'));

    // Imprimir / Guardar PDF con callback cierra el modal y entrega las 5 secciones
    await user.click(dialog.getByRole('button', { name: /Imprimir \/ Guardar PDF/ }));
    await waitFor(() => expect(onPreparePrintReport).toHaveBeenCalledOnce());
    const reportArg = onPreparePrintReport.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(reportArg).sort()).toEqual([
      'customers',
      'diagnosis',
      'loyalty',
      'operations',
      'overview',
    ]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('muestra error en FormAlert si la exportación devuelve 429', async () => {
    server.use(
      http.get(`${baseMetricsPath}/export`, () =>
        HttpResponse.json(
          {
            type: 'about:blank',
            title: 'Demasiados pedidos, probá más tarde',
            status: 429,
            code: 'rate_limited',
          },
          { status: 429, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    );

    const tab = createTab();
    tab.session.setAccessToken('token-owner');
    tab.hint.set();
    const user = userEvent.setup();
    renderWithSession(
      <main>
        <AnalyticsExportMenu
          merchantId={merchantId}
          filters={DEFAULT_ANALYTICS_FILTERS}
          activeTab="overview"
        />
      </main>,
      tab,
    );

    await user.click(screen.getByRole('button', { name: /Exportar informe/ }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: 'Descargar CSV' }));
    expect(await dialog.findByRole('alert')).toBeTruthy();
  });

  it('en modo standalone cierra el diálogo y espera el frame antes de llamar a window.print', async () => {
    const rafSpy = vi
      .spyOn(window, 'requestAnimationFrame')
      .mockImplementation((callback: FrameRequestCallback) => {
        callback(0);
        return 1;
      });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const tab = createTab();
    tab.session.setAccessToken('token-owner');
    tab.hint.set();
    const user = userEvent.setup();
    renderWithSession(
      <main>
        <AnalyticsExportMenu
          merchantId={merchantId}
          filters={DEFAULT_ANALYTICS_FILTERS}
          activeTab="overview"
        />
      </main>,
      tab,
    );

    await user.click(screen.getByRole('button', { name: /Exportar informe/ }));
    const dialog = within(screen.getByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: /Imprimir \/ Guardar PDF/ }));

    expect(rafSpy).toHaveBeenCalledOnce();
    expect(printSpy).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
});
