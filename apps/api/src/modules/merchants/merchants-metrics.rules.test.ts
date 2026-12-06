import { describe, expect, it } from 'vitest';
import {
  buildMetricsWindow,
  businessDateAt,
  fillDailyVisits,
  summarizeReviewMetrics,
} from './merchants-metrics.rules.ts';

const ARGENTINA = 'America/Argentina/Buenos_Aires';

describe('reglas puras de métricas del dueño', () => {
  it('rn40 corta el día de negocio en la medianoche de Argentina y respeta el timeZone inyectado', () => {
    // 2026-12-06 02:59Z es todavía 2026-12-05 23:59 en Argentina.
    expect(businessDateAt(new Date('2026-12-06T02:59:59Z'), ARGENTINA)).toBe('2026-12-05');
    // 2026-12-06 03:00Z ya es 2026-12-06 00:00 en Argentina.
    expect(businessDateAt(new Date('2026-12-06T03:00:00Z'), ARGENTINA)).toBe('2026-12-06');
    // En UTC el mismo instante 02:59Z ya pertenece al 2026-12-06.
    expect(businessDateAt(new Date('2026-12-06T02:59:59Z'), 'UTC')).toBe('2026-12-06');
  });

  it('rn40 arma exactamente 30 días calendario inclusive, incluso cruzando año bisiesto y cambio de año', () => {
    const leap = buildMetricsWindow(new Date('2028-03-01T15:00:00Z'), ARGENTINA);
    expect(leap.days).toBe(30);
    expect(leap.from).toBe('2028-02-01');
    expect(leap.to).toBe('2028-03-01');
    expect(leap.nextDayAfterTo).toBe('2028-03-02');
    expect(leap.dates).toHaveLength(30);
    expect(leap.dates).toContain('2028-02-29');

    const newYear = buildMetricsWindow(new Date('2026-01-10T15:00:00Z'), ARGENTINA);
    expect(newYear.from).toBe('2025-12-12');
    expect(newYear.to).toBe('2026-01-10');
    expect(newYear.dates[0]).toBe('2025-12-12');
    expect(newYear.dates[29]).toBe('2026-01-10');
  });

  it('hu19 rellena los 30 días con ceros y calcula el total de visitas', () => {
    const window = buildMetricsWindow(new Date('2026-12-06T15:00:00Z'), ARGENTINA);
    const visits = fillDailyVisits(window.dates, [
      { date: '2026-11-07', count: 2 },
      { date: '2026-12-06', count: 5 },
    ]);

    expect(visits.total).toBe(7);
    expect(visits.byDay).toHaveLength(30);
    expect(visits.byDay[0]).toEqual({ date: '2026-11-07', count: 2 });
    expect(visits.byDay[1]).toEqual({ date: '2026-11-08', count: 0 });
    expect(visits.byDay[29]).toEqual({ date: '2026-12-06', count: 5 });
  });

  it('hu19 y rn14 calculan promedio del período desde 1 reseña y Puntuación acumulada desde 3', () => {
    expect(
      summarizeReviewMetrics({
        periodScoreSum: 0,
        periodReviewCount: 0,
        cumulativeScoreSum: 0,
        cumulativeReviewCount: 0,
      }),
    ).toEqual({
      periodAverageScore: null,
      periodReviewCount: 0,
      cumulativeAverageScore: null,
      cumulativeReviewCount: 0,
      isNew: true,
    });

    // Con 2 reseñas acumuladas (y 1 en el período): el período ya muestra promedio, la acumulada sigue Nuevo.
    expect(
      summarizeReviewMetrics({
        periodScoreSum: 5,
        periodReviewCount: 1,
        cumulativeScoreSum: 9,
        cumulativeReviewCount: 2,
      }),
    ).toEqual({
      periodAverageScore: 5,
      periodReviewCount: 1,
      cumulativeAverageScore: null,
      cumulativeReviewCount: 2,
      isNew: true,
    });

    // Desde 3 reseñas acumuladas se muestra la Puntuación acumulada redondeada a 1 decimal.
    expect(
      summarizeReviewMetrics({
        periodScoreSum: 13,
        periodReviewCount: 3,
        cumulativeScoreSum: 14,
        cumulativeReviewCount: 3,
      }),
    ).toEqual({
      periodAverageScore: 4.3,
      periodReviewCount: 3,
      cumulativeAverageScore: 4.7,
      cumulativeReviewCount: 3,
      isNew: false,
    });

    // Comercio consolidado (isNew: false) sin reseñas en los últimos 30 días.
    expect(
      summarizeReviewMetrics({
        periodScoreSum: 0,
        periodReviewCount: 0,
        cumulativeScoreSum: 22,
        cumulativeReviewCount: 5,
      }),
    ).toEqual({
      periodAverageScore: null,
      periodReviewCount: 0,
      cumulativeAverageScore: 4.4,
      cumulativeReviewCount: 5,
      isNew: false,
    });
  });
});
