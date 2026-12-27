import { describe, expect, it } from 'vitest';
import {
  buildCsvReport,
  buildHeatmapGrid,
  classifyCustomerRfm,
  computeDelta,
  detectDailyAnomalies,
  evaluateOkrs,
  resolveAnalyticsWindow,
  sanitizeCsvCell,
} from './merchants-analytics.rules.ts';

const ARGENTINA = 'America/Argentina/Buenos_Aires';

describe('reglas puras de analítica ampliada del comercio', () => {
  it('rn40 resuelve presets, granularidad automática y período anterior en hora de Argentina', () => {
    // 2026-12-06 02:30Z es todavía 2026-12-05 23:30 en Argentina.
    const instant = new Date('2026-12-06T02:30:00Z');

    const last30 = resolveAnalyticsWindow(
      { preset: '30d', compare: 'previous_period', granularity: 'auto' },
      instant,
      ARGENTINA,
    );
    expect(last30.period).toEqual({
      from: '2026-11-06',
      to: '2026-12-05',
      nextDayAfterTo: '2026-12-06',
      days: 30,
    });
    expect(last30.previousPeriod).toEqual({
      from: '2026-10-07',
      to: '2026-11-05',
      nextDayAfterTo: '2026-11-06',
      days: 30,
    });
    expect(last30.granularity).toBe('day');
    expect(last30.buckets).toHaveLength(30);

    const last90 = resolveAnalyticsWindow(
      { preset: '90d', compare: 'none', granularity: 'auto' },
      instant,
      ARGENTINA,
    );
    expect(last90.granularity).toBe('week');
    expect(last90.previousPeriod).toBeNull();

    const last365 = resolveAnalyticsWindow(
      { preset: '365d', compare: 'previous_period', granularity: 'auto' },
      instant,
      ARGENTINA,
    );
    expect(last365.granularity).toBe('month');

    const lastMonth = resolveAnalyticsWindow(
      { preset: 'last_month', compare: 'none', granularity: 'day' },
      instant,
      ARGENTINA,
    );
    expect(lastMonth.period).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      nextDayAfterTo: '2026-12-01',
      days: 30,
    });

    // Presets restantes, cambio de año en last_month y bordes de granularidad (62/63 y 180/181 días).
    expect(
      resolveAnalyticsWindow(
        { preset: '7d', compare: 'none', granularity: 'auto' },
        instant,
        ARGENTINA,
      ).period.days,
    ).toBe(7);
    expect(
      resolveAnalyticsWindow(
        { preset: '180d', compare: 'none', granularity: 'auto' },
        instant,
        ARGENTINA,
      ).granularity,
    ).toBe('week');
    expect(
      resolveAnalyticsWindow(
        { preset: 'this_month', compare: 'none', granularity: 'auto' },
        instant,
        ARGENTINA,
      ).period,
    ).toMatchObject({ from: '2026-12-01', to: '2026-12-05', days: 5 });
    expect(
      resolveAnalyticsWindow(
        { preset: 'last_month', compare: 'none', granularity: 'auto' },
        new Date('2026-01-15T15:00:00Z'),
        ARGENTINA,
      ).period,
    ).toMatchObject({ from: '2025-12-01', to: '2025-12-31', days: 31 });
    expect(
      resolveAnalyticsWindow(
        {
          preset: 'custom',
          from: '2026-01-01',
          to: '2026-03-03',
          compare: 'none',
          granularity: 'auto',
        },
        instant,
        ARGENTINA,
      ).granularity,
    ).toBe('day');
    expect(
      resolveAnalyticsWindow(
        {
          preset: 'custom',
          from: '2026-01-01',
          to: '2026-03-04',
          compare: 'none',
          granularity: 'auto',
        },
        instant,
        ARGENTINA,
      ).granularity,
    ).toBe('week');
    expect(
      resolveAnalyticsWindow(
        {
          preset: 'custom',
          from: '2026-01-01',
          to: '2026-06-30',
          compare: 'none',
          granularity: 'auto',
        },
        instant,
        ARGENTINA,
      ).granularity,
    ).toBe('month');
  });

  it('calcula variaciones evitando división por cero o nulos', () => {
    expect(computeDelta(15, 10)).toEqual({ delta: 5, deltaPct: 50 });
    expect(computeDelta(10, 0)).toEqual({ delta: 10, deltaPct: null });
    expect(computeDelta(null, 5)).toEqual({ delta: null, deltaPct: null });
  });

  it('detecta días atípicos con mediana y MAD solo desde 14 días y con dispersión real', () => {
    const tooShort = Array.from({ length: 10 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visits: i === 5 ? 90 : 5,
    }));
    expect(detectDailyAnomalies(tooShort).list).toEqual([]);

    const baseline = Array.from({ length: 19 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visits: i % 2 === 0 ? 10 : 12,
    }));
    baseline.push({ date: '2026-11-20', visits: 45 });

    const detected = detectDailyAnomalies(baseline);
    expect(detected.list).toHaveLength(1);
    expect(detected.list[0]).toMatchObject({
      date: '2026-11-20',
      visits: 45,
      direction: 'high',
    });
    expect(detected.byDate.has('2026-11-20')).toBe(true);

    // Caída inusual, MAD = 0 (sin dispersión) y mediana = 0 (deviationPct null).
    const lowBaseline = Array.from({ length: 19 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visits: i % 2 === 0 ? 20 : 22,
    }));
    lowBaseline.push({ date: '2026-11-20', visits: 1 });
    expect(detectDailyAnomalies(lowBaseline).list[0]).toMatchObject({
      direction: 'low',
      visits: 1,
    });

    const flat = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visits: 5,
    }));
    expect(detectDailyAnomalies(flat).list).toEqual([]);

    // Con conteos no negativos, mediana = 0 implica MAD = 0 y se devuelve lista vacía sin dividir por cero.
    const zeroMedian = Array.from({ length: 14 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      visits: i < 8 ? 0 : i === 13 ? 30 : 2,
    }));
    expect(detectDailyAnomalies(zeroMedian).list).toEqual([]);
  });

  it('clasifica segmentos RFM y evalúa OKRs con metas guardadas y sugeridas', () => {
    expect(classifyCustomerRfm({ recencyDays: 10, totalVisits: 5 })).toBe('frequent');
    expect(classifyCustomerRfm({ recencyDays: 10, totalVisits: 2 })).toBe('growing');
    expect(classifyCustomerRfm({ recencyDays: 45, totalVisits: 8 })).toBe('at_risk');
    expect(classifyCustomerRfm({ recencyDays: 90, totalVisits: 1 })).toBe('dormant');

    const okrs = evaluateOkrs(
      {
        visits_total: 120,
        returning_rate_pct: 32,
        average_score: null,
        review_reply_rate_pct: 40,
        redemption_rate_pct: 35,
        review_conversion_pct: 20,
      },
      [{ metricKey: 'visits_total', targetValue: 100, periodKind: 'quarterly', updatedAt: null }],
    );

    const visitsOkr = okrs.find((o) => o.metricKey === 'visits_total');
    expect(visitsOkr).toMatchObject({
      status: 'achieved',
      isCustomTarget: true,
      periodKind: 'quarterly',
      progressPct: 120,
    });
    expect(okrs.find((o) => o.metricKey === 'returning_rate_pct')?.status).toBe('on_track');
    expect(okrs.find((o) => o.metricKey === 'average_score')?.status).toBe('no_data');
    expect(okrs.find((o) => o.metricKey === 'review_reply_rate_pct')?.status).toBe('at_risk');

    const boundaries = evaluateOkrs(
      {
        visits_total: 500,
        returning_rate_pct: 74.9,
        average_score: 3.75,
        review_reply_rate_pct: 75,
        redemption_rate_pct: 100,
        review_conversion_pct: 0,
      },
      [
        { metricKey: 'visits_total', targetValue: 100, periodKind: 'monthly', updatedAt: null },
        {
          metricKey: 'returning_rate_pct',
          targetValue: 100,
          periodKind: 'monthly',
          updatedAt: null,
        },
        { metricKey: 'average_score', targetValue: 5, periodKind: 'monthly', updatedAt: null },
        {
          metricKey: 'review_reply_rate_pct',
          targetValue: 100,
          periodKind: 'monthly',
          updatedAt: null,
        },
        {
          metricKey: 'redemption_rate_pct',
          targetValue: 100,
          periodKind: 'monthly',
          updatedAt: null,
        },
      ],
    );
    expect(boundaries.find((o) => o.metricKey === 'visits_total')?.progressPct).toBe(200);
    expect(boundaries.find((o) => o.metricKey === 'returning_rate_pct')?.status).toBe('at_risk');
    expect(boundaries.find((o) => o.metricKey === 'average_score')?.status).toBe('on_track');
    expect(boundaries.find((o) => o.metricKey === 'review_reply_rate_pct')?.status).toBe(
      'on_track',
    );
    expect(boundaries.find((o) => o.metricKey === 'redemption_rate_pct')?.status).toBe('achieved');
  });

  it('rn41 construye la grilla 7x24 marcando franjas abiertas incluso en horarios nocturnos', () => {
    const grid = buildHeatmapGrid(
      [{ dayOfWeek: 5, opensAt: '20:00', closesAt: '02:00' }],
      [{ dayOfWeek: 6, hour: 1, visits: 9 }],
    );
    expect(grid).toHaveLength(7 * 24);
    expect(grid.find((c) => c.dayOfWeek === 5 && c.hour === 22)?.isOpen).toBe(true);
    expect(grid.find((c) => c.dayOfWeek === 6 && c.hour === 1)).toMatchObject({
      isOpen: true,
      visits: 9,
    });
    expect(grid.find((c) => c.dayOfWeek === 6 && c.hour === 2)?.isOpen).toBe(false);
  });

  it('neutraliza fórmulas peligrosas contra CSV Injection y conserva BOM UTF-8', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('  =SUM(A1:A2)')).toBe("'  =SUM(A1:A2)");
    expect(sanitizeCsvCell('\t+cmd')).toBe("'\t+cmd");
    expect(sanitizeCsvCell('\r-cmd')).toBe(`"'\r-cmd"`);
    expect(sanitizeCsvCell('\n@cmd')).toBe(`"'\n@cmd"`);
    expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(sanitizeCsvCell('-1+1')).toBe("'-1+1");
    expect(sanitizeCsvCell('@HYPERLINK("x")')).toBe(`"'@HYPERLINK(""x"")"`);
    expect(sanitizeCsvCell(null)).toBe('');
    expect(sanitizeCsvCell(undefined)).toBe('');
    expect(sanitizeCsvCell('Texto, con "comillas"')).toBe('"Texto, con ""comillas"""');

    const csv = buildCsvReport({
      metadata: [['Período', '2026-11-01 a 2026-11-30']],
      headers: ['Posición', 'Nombre'],
      rows: [[1, '=EVIL()']],
    });
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("1,'=EVIL()");
  });
});
