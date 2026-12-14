import { describe, expect, it, vi } from 'vitest';
import type { MerchantMetricsRepository } from './merchants-metrics.repository.ts';
import {
  createMerchantMetricsService,
  MerchantMetricsNotFoundError,
} from './merchants-metrics.service.ts';

const merchantId = '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0';
const clock = new Date('2026-12-06T02:30:00Z'); // 2026-12-05 23:30 en Argentina

type Snapshot = Awaited<ReturnType<MerchantMetricsRepository['getMetricsSnapshot']>>;

function setup(
  options: {
    snapshot?: Snapshot;
    now?: Date;
    timeZone?: string;
  } = {},
) {
  const defaultSnapshot: NonNullable<Snapshot> = {
    dailyVisits: [
      { date: '2026-11-06', count: 1 },
      { date: '2026-12-05', count: 3 },
    ],
    deliveredCount: 4,
    periodReviewCount: 2,
    periodScoreSum: 9,
    cumulativeReviewCount: 5,
    cumulativeScoreSum: 22,
  };
  const repository = {
    getMetricsSnapshot: vi
      .fn<MerchantMetricsRepository['getMetricsSnapshot']>()
      .mockResolvedValue('snapshot' in options ? options.snapshot : defaultSnapshot),
  };
  const service = createMerchantMetricsService({
    repository,
    now: () => options.now ?? clock,
    ...(options.timeZone !== undefined && { timeZone: options.timeZone }),
  });
  return { service, repository };
}

describe('métricas del dueño', () => {
  it('hu19, rn14 y rn40 arman el período de 30 días en hora de Argentina y resumen visitas, canjes y reseñas', async () => {
    const { service, repository } = setup();
    const metrics = await service.getMerchantMetrics(merchantId);

    expect(repository.getMetricsSnapshot).toHaveBeenCalledExactlyOnceWith(
      merchantId,
      expect.objectContaining({
        days: 30,
        from: '2026-11-06',
        to: '2026-12-05',
        nextDayAfterTo: '2026-12-06',
      }),
      'America/Argentina/Buenos_Aires',
    );
    expect(metrics.period).toEqual({ days: 30, from: '2026-11-06', to: '2026-12-05' });
    expect(metrics.visits.total).toBe(4);
    expect(metrics.visits.byDay).toHaveLength(30);
    expect(metrics.visits.byDay[0]).toEqual({ date: '2026-11-06', count: 1 });
    expect(metrics.visits.byDay[29]).toEqual({ date: '2026-12-05', count: 3 });
    expect(metrics.redemptions).toEqual({ deliveredCount: 4 });
    expect(metrics.reviews).toEqual({
      periodAverageScore: 4.5,
      periodReviewCount: 2,
      cumulativeAverageScore: 4.4,
      cumulativeReviewCount: 5,
      isNew: false,
    });
  });

  it('rn40 reenvía el timeZone inyectado y ajusta la ventana a esa zona horaria', async () => {
    const { service, repository } = setup({ timeZone: 'UTC' });
    const metrics = await service.getMerchantMetrics(merchantId);

    expect(repository.getMetricsSnapshot).toHaveBeenCalledExactlyOnceWith(
      merchantId,
      expect.objectContaining({
        from: '2026-11-07',
        to: '2026-12-06',
        nextDayAfterTo: '2026-12-07',
      }),
      'UTC',
    );
    expect(metrics.period).toEqual({ days: 30, from: '2026-11-07', to: '2026-12-06' });
  });

  it('rn24 lanza MerchantMetricsNotFoundError si el comercio ya no está activo o no existe', async () => {
    const { service } = setup({ snapshot: undefined });
    await expect(service.getMerchantMetrics(merchantId)).rejects.toBeInstanceOf(
      MerchantMetricsNotFoundError,
    );
  });
});
