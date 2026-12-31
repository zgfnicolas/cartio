'use client';

import { useId } from 'react';
import { MERCHANT_METRICS_CATALOG, type MerchantAnalyticsOverviewResponse } from '@cartio/shared';
import { AlertTriangle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { TrendComparisonChart } from './analytics-charts';
import { AnalyticsKpiCard } from './analytics-kpi-card';
import { AnalyticsOkrSection } from './analytics-okr-section';

const intFmt = new Intl.NumberFormat('es-AR');
const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const dayFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });

export function AnalyticsOverviewTab({
  merchantId,
  data,
}: {
  merchantId: string;
  data: MerchantAnalyticsOverviewResponse;
}) {
  const { kpis, okrs, guardrails, series, anomalies, meta } = data;
  const showPrevious = meta.previousPeriod !== null;
  const kpisHeadingId = useId();
  const guardrailsHeadingId = useId();

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby={kpisHeadingId} className="flex flex-col gap-3">
        <h3 id={kpisHeadingId} className="font-display text-xl font-bold">
          Indicadores clave (KPIs)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AnalyticsKpiCard metricId="visits_total" kpi={kpis.visitsTotal} />
          <AnalyticsKpiCard metricId="unique_customers" kpi={kpis.uniqueCustomers} />
          <AnalyticsKpiCard metricId="returning_rate_pct" kpi={kpis.returningRatePct} />
          <AnalyticsKpiCard metricId="redemptions_delivered" kpi={kpis.redemptionsDelivered} />
          <AnalyticsKpiCard metricId="average_score" kpi={kpis.periodAverageScore} />
          <Card className="gap-2">
            <h4 className="text-sm font-semibold text-ink">
              {MERCHANT_METRICS_CATALOG.cumulative_average_score.label}
            </h4>
            <p className="font-mono text-2xl font-bold text-ink">
              {kpis.cumulativeAverageScore.value === null
                ? 'Nuevo'
                : `${decFmt.format(kpis.cumulativeAverageScore.value)} ★`}
            </p>
            <p className="text-xs text-ink-muted">
              {intFmt.format(kpis.cumulativeAverageScore.reviewCount)} reseñas publicadas totales
              {kpis.cumulativeAverageScore.isNew && ' · visible desde 3 reseñas (RN-14)'}
            </p>
          </Card>
          <AnalyticsKpiCard metricId="would_return_rate_pct" kpi={kpis.wouldReturnRatePct} />
          <AnalyticsKpiCard
            metricId="new_favorites"
            kpi={kpis.newFavorites}
            subtitle={`Acumulado: ${intFmt.format(kpis.totalFavorites)} favoritos`}
          />
          <AnalyticsKpiCard metricId="review_conversion_pct" kpi={kpis.reviewConversionPct} />
          <AnalyticsKpiCard metricId="review_reply_rate_pct" kpi={kpis.reviewReplyRatePct} />
        </div>
      </section>

      <section aria-labelledby={guardrailsHeadingId} className="flex flex-col gap-3">
        <h3 id={guardrailsHeadingId} className="font-display text-xl font-bold">
          Métricas de resguardo (guardrails)
        </h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <AnalyticsKpiCard metricId="voided_visit_rate_pct" kpi={guardrails.voidedVisitRatePct} />
          <AnalyticsKpiCard metricId="low_rating_rate_pct" kpi={guardrails.lowRatingRatePct} />
          <AnalyticsKpiCard
            metricId="expired_redemption_rate_pct"
            kpi={guardrails.expiredRedemptionRatePct}
          />
          <Card className="gap-2 bg-sunken">
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-sm font-semibold text-ink">
                {MERCHANT_METRICS_CATALOG.stamps_expiring_30d.label}
              </h4>
              <Badge variant="tag">Control</Badge>
            </div>
            <p className="font-mono text-2xl font-bold text-ink">
              {intFmt.format(guardrails.stampsExpiring30d)}
            </p>
            <p className="text-xs text-ink-muted">
              Sellos vigentes hoy que vencerán dentro de los próximos 30 días.
            </p>
          </Card>
        </div>
      </section>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">Evolución en el período</h3>
          <p className="text-sm text-ink-muted">
            Comparación por{' '}
            {meta.granularity === 'day' ? 'día' : meta.granularity === 'week' ? 'semana' : 'mes'}
            {meta.previousPeriod &&
              ` contra ${dayFormat.format(new Date(meta.previousPeriod.from))} – ${dayFormat.format(new Date(meta.previousPeriod.to))}`}
            .
          </p>
        </div>
        <TrendComparisonChart series={series} showPrevious={showPrevious} />
      </Card>

      {anomalies.length > 0 && (
        <Card className="gap-3 bg-sunken">
          <div className="flex items-center gap-2">
            <AlertTriangle aria-hidden="true" className="size-5 shrink-0 text-ink" />
            <h3 className="font-display text-lg font-bold">
              Días atípicos detectados ({anomalies.length})
            </h3>
          </div>
          <p className="text-sm text-ink-muted">
            Calculados con mediana y desviación absoluta mediana (MAD). Los valores extremos no se
            eliminan: se señalan para que revises si hubo eventos, promociones o cierres.
          </p>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" role="list">
            {anomalies.map((item) => (
              <li
                key={item.date}
                className="flex flex-col gap-1 rounded-sm border-2 border-ink bg-paper p-3 text-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{dayFormat.format(new Date(item.date))}</span>
                  <Badge
                    className={
                      item.direction === 'high' ? 'bg-mustard text-ink' : 'bg-orange-soft text-ink'
                    }
                  >
                    {item.direction === 'high' ? 'Pico inusual' : 'Caída inusual'}
                  </Badge>
                </div>
                <p className="font-mono text-xs">
                  {intFmt.format(item.visits)} visitas vs mediana{' '}
                  {decFmt.format(item.expectedMedian)}
                  {item.deviationPct !== null &&
                    ` (${item.deviationPct > 0 ? '+' : ''}${decFmt.format(item.deviationPct)} %)`}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <AnalyticsOkrSection merchantId={merchantId} okrs={okrs} periodDays={meta.period.days} />
    </div>
  );
}
