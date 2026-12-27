'use client';

import {
  MERCHANT_METRICS_CATALOG,
  type KpiComparison,
  type MerchantMetricDefinition,
  type MerchantMetricId,
} from '@cartio/shared';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const intFmt = new Intl.NumberFormat('es-AR');
const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const arsFmt = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 0,
});

function formatMetricValue(value: number | null, unit: MerchantMetricDefinition['unit']): string {
  if (value === null) return 'Sin datos';
  switch (unit) {
    case 'count':
      return intFmt.format(value);
    case 'percent':
      return `${decFmt.format(value)} %`;
    case 'score':
      return `${decFmt.format(value)} ★`;
    case 'currency_ars':
      return arsFmt.format(value / 100);
    case 'minutes':
      return `${decFmt.format(value)} min`;
    case 'hours':
      return `${decFmt.format(value)} h`;
  }
}

export function AnalyticsKpiCard({
  metricId,
  kpi,
  subtitle,
}: {
  metricId: MerchantMetricId;
  kpi: KpiComparison;
  subtitle?: string;
}) {
  const def = MERCHANT_METRICS_CATALOG[metricId];
  const isGuardrail = def.category === 'guardrail';

  let trendTone = 'text-ink-muted';
  let trendWord = 'Sin cambios';
  let TrendIcon = Minus;

  if (kpi.delta !== null && kpi.delta !== 0) {
    const isUp = kpi.delta > 0;
    TrendIcon = isUp ? TrendingUp : TrendingDown;
    const isFavorable =
      def.favorableDirection === 'neutral'
        ? null
        : (isUp && def.favorableDirection === 'up') || (!isUp && def.favorableDirection === 'down');
    trendTone = isFavorable === null ? 'text-ink' : isFavorable ? 'text-success' : 'text-error';
    trendWord = isUp ? 'Subió' : 'Bajó';
  }

  return (
    <Card className={cn('gap-2', isGuardrail && 'bg-sunken')}>
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-ink">{def.label}</h4>
        {isGuardrail && <Badge variant="tag">Control</Badge>}
      </div>

      <p className="font-mono text-2xl font-bold text-ink">
        {formatMetricValue(kpi.value, def.unit)}
      </p>

      {kpi.previousValue !== null && kpi.delta !== null && (
        <p className={cn('flex items-center gap-1.5 text-xs font-semibold', trendTone)}>
          <TrendIcon aria-hidden="true" className="size-4 shrink-0" />
          <span>
            {trendWord} {kpi.delta > 0 ? `+${decFmt.format(kpi.delta)}` : decFmt.format(kpi.delta)}
            {kpi.deltaPct !== null &&
              ` (${kpi.deltaPct > 0 ? '+' : ''}${decFmt.format(kpi.deltaPct)} %)`}
          </span>
        </p>
      )}

      {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
      {kpi.sampleSize !== undefined && (
        <p className="text-xs text-ink-muted">Base: {intFmt.format(kpi.sampleSize)}</p>
      )}

      <details className="no-print mt-auto text-xs text-ink-muted">
        <summary className="cursor-pointer font-medium hover:text-ink">Definición</summary>
        <p className="mt-1">{def.description}</p>
        <p className="mt-0.5 font-mono text-xs">{def.formula}</p>
      </details>
    </Card>
  );
}
