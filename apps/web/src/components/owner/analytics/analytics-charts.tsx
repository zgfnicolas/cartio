'use client';

import { useState } from 'react';
import { Chip } from '@/components/ui/chip';
import { DAY_OF_WEEK_SHORT } from '@/lib/owner/analytics-filters';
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

export const CHART_PALETTE = [
  'var(--color-orange)',
  'var(--color-blue)',
  'var(--color-mustard)',
  'var(--color-ink-muted)',
  'var(--color-success)',
  'var(--color-error)',
] as const;

export type TrendPoint = {
  bucket: string;
  label: string;
  visits: number;
  previousVisits: number | null;
  redemptions: number;
  reviews: number;
  isAnomaly: boolean;
  anomalyDirection: 'high' | 'low' | null;
  anomalyZScore: number | null;
};

type TrendMetricKey = 'visits' | 'redemptions' | 'reviews';

const TREND_METRIC_META: Record<TrendMetricKey, { label: string; color: string }> = {
  visits: { label: 'Visitas', color: 'var(--color-orange)' },
  redemptions: { label: 'Canjes entregados', color: 'var(--color-blue)' },
  reviews: { label: 'Reseñas publicadas', color: 'var(--color-mustard)' },
};

/** Gráfico SVG combinado (barras + línea comparativa + marcadores de anomalía) con tabla alternativa. */
export function TrendComparisonChart({
  series,
  showPrevious,
}: {
  series: readonly TrendPoint[];
  showPrevious: boolean;
}) {
  const [metric, setMetric] = useState<TrendMetricKey>('visits');

  if (series.length === 0) {
    return <p className="text-sm text-ink-muted">No hay datos en el período elegido.</p>;
  }

  const values = series.map((point) => point[metric]);
  const prevValues =
    metric === 'visits' && showPrevious ? series.map((point) => point.previousVisits ?? 0) : [];
  const rawMax = Math.max(1, ...values, ...prevValues);
  const maxY = Math.ceil(rawMax * 1.15);

  const width = 720;
  const height = 250;
  const padLeft = 44;
  const padRight = 16;
  const padTop = 20;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const slotW = plotW / series.length;
  const barW = Math.max(4, Math.min(28, slotW * 0.68));
  const yTicks = [0, Math.round(maxY / 2), maxY];
  const xStep = Math.max(1, Math.ceil(series.length / 8));

  const yFor = (val: number) => padTop + plotH - (val / maxY) * plotH;
  const prevLinePoints =
    metric === 'visits' && showPrevious
      ? series
          .map((point, index) => {
            if (point.previousVisits === null) return null;
            const cx = padLeft + index * slotW + slotW / 2;
            const cy = yFor(point.previousVisits);
            return `${cx.toFixed(1)},${cy.toFixed(1)}`;
          })
          .filter((p): p is string => p !== null)
      : [];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="no-print flex flex-wrap gap-2"
          role="group"
          aria-label="Métrica de la serie"
        >
          {(Object.keys(TREND_METRIC_META) as TrendMetricKey[]).map((key) => (
            <Chip key={key} selected={metric === key} onClick={() => setMetric(key)}>
              {TREND_METRIC_META[key].label}
            </Chip>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="inline-block size-3 rounded-xs border border-ink"
              style={{ backgroundColor: TREND_METRIC_META[metric].color }}
            />
            Período actual
          </span>
          {metric === 'visits' && showPrevious && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="inline-block h-0.5 w-4 bg-blue" />
              Período anterior
            </span>
          )}
          {metric === 'visits' && (
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="inline-block size-3 rounded-full border border-ink bg-mustard"
              />
              Día atípico (MAD)
            </span>
          )}
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Evolución de ${TREND_METRIC_META[metric].label} en ${series.length} puntos`}
          className="h-auto w-full min-w-130"
        >
          {yTicks.map((tick) => {
            const y = yFor(tick);
            return (
              <g key={tick}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="var(--color-line-muted)"
                  strokeDasharray="4 4"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  fontSize="12"
                  fill="var(--color-ink-muted)"
                  className="font-mono"
                >
                  {intFmt.format(tick)}
                </text>
              </g>
            );
          })}

          <line
            x1={padLeft}
            y1={padTop + plotH}
            x2={width - padRight}
            y2={padTop + plotH}
            stroke="var(--color-ink)"
            strokeWidth="2"
          />

          {series.map((point, index) => {
            const val = point[metric];
            const barH = (val / maxY) * plotH;
            const x = padLeft + index * slotW + (slotW - barW) / 2;
            const y = padTop + plotH - barH;
            const highlightAnomaly = metric === 'visits' && point.isAnomaly;
            const fill = highlightAnomaly
              ? 'var(--color-mustard)'
              : TREND_METRIC_META[metric].color;

            return (
              <g key={point.bucket}>
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={Math.max(val > 0 ? 2 : 0, barH)}
                  fill={fill}
                  stroke="var(--color-ink)"
                  strokeWidth={highlightAnomaly ? '2' : '1.5'}
                >
                  <title>
                    {`${point.label}: ${intFmt.format(val)} ${TREND_METRIC_META[metric].label.toLowerCase()}${
                      point.previousVisits !== null && metric === 'visits'
                        ? ` (anterior: ${intFmt.format(point.previousVisits)})`
                        : ''
                    }${highlightAnomaly ? ` · Día atípico (${point.anomalyDirection === 'high' ? 'pico' : 'caída'})` : ''}`}
                  </title>
                </rect>
                {highlightAnomaly && (
                  <circle
                    cx={x + barW / 2}
                    cy={Math.max(8, y - 6)}
                    r="4"
                    fill="var(--color-mustard)"
                    stroke="var(--color-ink)"
                    strokeWidth="1.5"
                  />
                )}
                {index % xStep === 0 && (
                  <text
                    x={x + barW / 2}
                    y={height - 12}
                    textAnchor="middle"
                    fontSize="12"
                    fill="var(--color-ink-muted)"
                    className="font-mono"
                  >
                    {point.label}
                  </text>
                )}
              </g>
            );
          })}

          {prevLinePoints.length > 1 && (
            <polyline
              fill="none"
              stroke="var(--color-blue)"
              strokeWidth="2.5"
              strokeDasharray="5 4"
              points={prevLinePoints.join(' ')}
            />
          )}
          {metric === 'visits' &&
            showPrevious &&
            series.map((point, index) => {
              if (point.previousVisits === null) return null;
              const cx = padLeft + index * slotW + slotW / 2;
              const cy = yFor(point.previousVisits);
              return (
                <circle
                  key={`prev-${point.bucket}`}
                  cx={cx}
                  cy={cy}
                  r="3"
                  fill="var(--color-paper)"
                  stroke="var(--color-blue)"
                  strokeWidth="2"
                />
              );
            })}
        </svg>
      </div>

      <details className="rounded-md border-2 border-ink bg-sunken/50 p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          Ver tabla de datos de la serie
        </summary>
        <div className="mt-3 max-h-72 overflow-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Serie temporal de visitas, canjes y reseñas</caption>
            <thead className="bg-sunken">
              <tr>
                <th scope="col" className="p-2">
                  Período
                </th>
                <th scope="col" className="p-2 text-right">
                  Visitas
                </th>
                {showPrevious && (
                  <th scope="col" className="p-2 text-right">
                    Visitas anteriores
                  </th>
                )}
                <th scope="col" className="p-2 text-right">
                  Canjes
                </th>
                <th scope="col" className="p-2 text-right">
                  Reseñas
                </th>
              </tr>
            </thead>
            <tbody>
              {series.map((row) => (
                <tr key={row.bucket} className="border-b border-line-muted">
                  <th scope="row" className="p-2 font-normal">
                    {row.bucket}
                    {row.isAnomaly && (
                      <span className="ml-2 rounded-sm border border-ink bg-mustard px-1.5 py-0.5 text-xs font-semibold text-ink">
                        Atípico
                      </span>
                    )}
                  </th>
                  <td className="p-2 text-right font-mono">{intFmt.format(row.visits)}</td>
                  {showPrevious && (
                    <td className="p-2 text-right font-mono">
                      {row.previousVisits === null ? '—' : intFmt.format(row.previousVisits)}
                    </td>
                  )}
                  <td className="p-2 text-right font-mono">{intFmt.format(row.redemptions)}</td>
                  <td className="p-2 text-right font-mono">{intFmt.format(row.reviews)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export type HorizontalBarItem = {
  key: string;
  label: string;
  value: number;
  formattedValue?: string | undefined;
  secondary?: string | undefined;
};

const BAR_ACCENT_CLASSES = {
  orange: 'bg-orange',
  blue: 'bg-blue',
  mustard: 'bg-mustard',
  lime: 'bg-lime',
  error: 'bg-error',
} as const;

export function HorizontalBarChart({
  items,
  accent = 'orange',
  maxValue,
  emptyMessage = 'Sin datos suficientes en el período.',
}: {
  items: readonly HorizontalBarItem[];
  accent?: keyof typeof BAR_ACCENT_CLASSES;
  maxValue?: number;
  emptyMessage?: string;
}) {
  if (items.length === 0) {
    return <p className="text-sm text-ink-muted">{emptyMessage}</p>;
  }
  const max = maxValue ?? Math.max(1, ...items.map((item) => item.value));

  return (
    <ul className="flex flex-col gap-2.5" role="list">
      {items.map((item) => {
        const pct = Math.max(0, Math.min(100, (item.value / max) * 100));
        return (
          <li key={item.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium text-ink">{item.label}</span>
              <span className="font-mono text-xs text-ink">
                {item.formattedValue ?? intFmt.format(item.value)}
                {item.secondary && (
                  <span className="ml-1.5 font-sans text-ink-muted">({item.secondary})</span>
                )}
              </span>
            </div>
            <div className="h-4 w-full overflow-hidden rounded-sm border-2 border-ink bg-sunken">
              <div
                className={cn('h-full border-r-2 border-ink', BAR_ACCENT_CLASSES[accent])}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export type DistributionSlice = {
  key: string;
  label: string;
  value: number;
  hint?: string | undefined;
};

/** Gráfico donut SVG + barra apilada 100 % y leyenda accesible. */
export function StackedDonutChart({
  title,
  slices,
  emptyMessage = 'Sin datos en este período.',
}: {
  title: string;
  slices: readonly DistributionSlice[];
  emptyMessage?: string;
}) {
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  if (total === 0) {
    return <p className="text-sm text-ink-muted">{emptyMessage}</p>;
  }

  const radius = 44;
  const circumference = 2 * Math.PI * radius;
  const segments = slices.map((slice, index) => {
    const startRatio = slices.slice(0, index).reduce((sum, prev) => sum + prev.value / total, 0);
    const ratio = slice.value / total;
    return {
      slice,
      ratio,
      dash: ratio * circumference,
      offset: -startRatio * circumference,
      color: CHART_PALETTE[index % CHART_PALETTE.length]!,
    };
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-4">
        <svg
          width="124"
          height="124"
          viewBox="0 0 124 124"
          role="img"
          aria-label={`${title}: ${intFmt.format(total)} en total`}
          className="shrink-0"
        >
          <circle
            cx="62"
            cy="62"
            r={radius}
            fill="none"
            stroke="var(--color-sunken)"
            strokeWidth="22"
          />
          {segments.map(({ slice, ratio, dash, offset, color }) => (
            <circle
              key={slice.key}
              cx="62"
              cy="62"
              r={radius}
              fill="none"
              stroke={color}
              strokeWidth="22"
              strokeDasharray={`${dash} ${circumference}`}
              strokeDashoffset={offset}
              transform="rotate(-90 62 62)"
            >
              <title>{`${slice.label}: ${intFmt.format(slice.value)} (${decFmt.format(ratio * 100)} %)`}</title>
            </circle>
          ))}
          <circle
            cx="62"
            cy="62"
            r="32"
            fill="var(--color-paper)"
            stroke="var(--color-ink)"
            strokeWidth="2"
          />
          <circle cx="62" cy="62" r="56" fill="none" stroke="var(--color-ink)" strokeWidth="2" />
          <text
            x="62"
            y="66"
            textAnchor="middle"
            fontSize="14"
            fontWeight="700"
            fill="var(--color-ink)"
            className="font-mono"
          >
            {intFmt.format(total)}
          </text>
        </svg>

        <ul className="flex min-w-44 flex-1 flex-col gap-1.5 text-sm" role="list">
          {slices.map((slice, index) => {
            const pct = (slice.value / total) * 100;
            const color = CHART_PALETTE[index % CHART_PALETTE.length]!;
            return (
              <li key={slice.key} className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="inline-block size-3 shrink-0 rounded-xs border border-ink"
                    style={{ backgroundColor: color }}
                  />
                  <span>{slice.label}</span>
                </span>
                <span className="font-mono text-xs">
                  {intFmt.format(slice.value)} ({decFmt.format(pct)} %)
                  {slice.hint && <span className="ml-1 text-ink-muted">· {slice.hint}</span>}
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div
        aria-hidden="true"
        className="flex h-3 w-full overflow-hidden rounded-sm border-2 border-ink bg-sunken"
      >
        {slices.map((slice, index) => {
          const pct = (slice.value / total) * 100;
          if (pct <= 0) return null;
          return (
            <div
              key={`bar-${slice.key}`}
              style={{
                width: `${pct}%`,
                backgroundColor: CHART_PALETTE[index % CHART_PALETTE.length],
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export type HeatmapCell = {
  dayOfWeek: number;
  hour: number;
  visits: number;
  isOpen: boolean;
};

/** Mapa de calor semanal 7×24 en hora de Argentina cruzado con horarios abiertos (RN-41). */
export function WeeklyHeatmapChart({ cells }: { cells: readonly HeatmapCell[] }) {
  const maxVisits = Math.max(1, ...cells.map((c) => c.visits));
  const lookup = new Map(cells.map((c) => [`${c.dayOfWeek}:${c.hour}`, c]));

  const cellStyle = (visits: number, isOpen: boolean) => {
    if (visits === 0) {
      return isOpen ? 'bg-paper text-ink-muted' : 'bg-sunken/70 text-ink-muted';
    }
    const ratio = visits / maxVisits;
    if (ratio >= 0.75) return 'bg-ink text-paper font-bold';
    if (ratio >= 0.45) return 'bg-orange text-ink font-bold';
    if (ratio >= 0.2) return 'bg-mustard text-ink font-semibold';
    return 'bg-orange-soft text-ink';
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
        <span>Intensidad de visitas:</span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-3 border border-ink bg-paper" /> 0 (abierto)
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-3 border border-ink bg-orange-soft" /> Baja
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-3 border border-ink bg-mustard" /> Media
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-3 border border-ink bg-orange" /> Alta
        </span>
        <span className="inline-flex items-center gap-1">
          <span aria-hidden="true" className="size-3 border border-ink bg-ink" /> Pico
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-165 border-collapse text-center text-xs">
          <caption className="sr-only">
            Visitas por día de la semana y hora en zona horaria de Argentina
          </caption>
          <thead>
            <tr>
              <th scope="col" className="p-1 text-left font-semibold">
                Día
              </th>
              {Array.from({ length: 24 }, (_, hour) => (
                <th key={hour} scope="col" className="p-0.5 font-mono text-xs font-normal">
                  {String(hour).padStart(2, '0')}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {WEEKDAY_ORDER.map((day) => (
              <tr key={day}>
                <th scope="row" className="p-1 text-left font-semibold">
                  {DAY_OF_WEEK_SHORT[day]}
                </th>
                {Array.from({ length: 24 }, (_, hour) => {
                  const cell = lookup.get(`${day}:${hour}`) ?? {
                    dayOfWeek: day,
                    hour,
                    visits: 0,
                    isOpen: false,
                  };
                  return (
                    <td
                      key={hour}
                      title={`${DAY_OF_WEEK_SHORT[day]} ${String(hour).padStart(2, '0')}:00 · ${cell.visits} visitas · ${cell.isOpen ? 'Abierto' : 'Cerrado'}`}
                      className={cn(
                        'h-7 min-w-6 border border-ink/40 font-mono text-xs',
                        cellStyle(cell.visits, cell.isOpen),
                      )}
                    >
                      {cell.visits > 0 ? cell.visits : cell.isOpen ? '·' : ''}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Radar pentagonal SVG para los 5 aspectos de experiencia (1..5). */
export function RadarAspectsChart({
  aspects,
}: {
  aspects: readonly { label: string; average: number | null; count: number }[];
}) {
  const hasData = aspects.some((a) => a.average !== null);
  if (!hasData) {
    return (
      <p className="text-sm text-ink-muted">Todavía no hay puntajes por aspecto en este período.</p>
    );
  }

  const cx = 160;
  const cy = 142;
  const maxR = 92;
  const count = aspects.length;

  const pointAt = (index: number, value: number) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / count;
    const r = (value / 5) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
    };
  };

  const rings = [1, 2, 3, 4, 5].map((level) =>
    aspects
      .map((_, index) => {
        const p = pointAt(index, level);
        return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
      })
      .join(' '),
  );

  const dataPolygon = aspects
    .map((aspect, index) => {
      const p = pointAt(index, aspect.average ?? 0);
      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="grid grid-cols-1 items-center gap-4 md:grid-cols-2">
      <svg
        viewBox="0 0 320 280"
        role="img"
        aria-label="Radar de los cinco aspectos de reseñas de 1 a 5 estrellas"
        className="mx-auto h-auto w-full max-w-80"
      >
        {rings.map((points, idx) => (
          <polygon
            key={idx}
            points={points}
            fill="none"
            stroke={idx === 4 ? 'var(--color-ink)' : 'var(--color-line-muted)'}
            strokeWidth={idx === 4 ? '1.5' : '1'}
          />
        ))}
        {aspects.map((aspect, index) => {
          const end = pointAt(index, 5);
          const labelPos = pointAt(index, 6.05);
          return (
            <g key={aspect.label}>
              <line
                x1={cx}
                y1={cy}
                x2={end.x}
                y2={end.y}
                stroke="var(--color-line-muted)"
                strokeWidth="1"
              />
              <text
                x={labelPos.x}
                y={labelPos.y}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="12"
                fontWeight="600"
                fill="var(--color-ink)"
              >
                {aspect.label}
              </text>
            </g>
          );
        })}
        <polygon
          points={dataPolygon}
          fill="var(--color-orange)"
          fillOpacity={0.35}
          stroke="var(--color-orange)"
          strokeWidth="2.5"
        />
        {aspects.map((aspect, index) => {
          if (aspect.average === null) return null;
          const p = pointAt(index, aspect.average);
          return (
            <circle
              key={`dot-${aspect.label}`}
              cx={p.x}
              cy={p.y}
              r="4"
              fill="var(--color-orange)"
              stroke="var(--color-ink)"
              strokeWidth="1.5"
            >
              <title>{`${aspect.label}: ${decFmt.format(aspect.average)} / 5 (${aspect.count} reseñas)`}</title>
            </circle>
          );
        })}
      </svg>

      <HorizontalBarChart
        maxValue={5}
        accent="mustard"
        items={aspects.map((aspect) => ({
          key: aspect.label,
          label: aspect.label,
          value: aspect.average ?? 0,
          formattedValue:
            aspect.average === null ? 'Sin datos' : `${decFmt.format(aspect.average)} / 5`,
          secondary: `${intFmt.format(aspect.count)} resp.`,
        }))}
      />
    </div>
  );
}

export type FunnelStep = {
  key: string;
  label: string;
  count: number;
  accent?: keyof typeof BAR_ACCENT_CLASSES;
};

/** Embudo de conversión escalonado con tasa relativa al primer paso. */
export function FunnelChart({ steps }: { steps: readonly FunnelStep[] }) {
  const base = Math.max(1, steps[0]?.count ?? 0);
  if ((steps[0]?.count ?? 0) === 0 && steps.every((s) => s.count === 0)) {
    return <p className="text-sm text-ink-muted">Sin actividad registrada en el período.</p>;
  }

  return (
    <ol className="flex flex-col gap-2.5" role="list">
      {steps.map((step) => {
        const pct = Math.min(100, (step.count / base) * 100);
        return (
          <li key={step.key} className="flex flex-col gap-1">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold">{step.label}</span>
              <span className="font-mono text-xs">
                {intFmt.format(step.count)} ({decFmt.format(pct)} %)
              </span>
            </div>
            <div className="h-6 w-full overflow-hidden rounded-sm border-2 border-ink bg-sunken">
              <div
                className={cn(
                  'h-full border-r-2 border-ink',
                  BAR_ACCENT_CLASSES[step.accent ?? 'blue'],
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** Diagrama de caja simplificado (P25, mediana, P75 y promedio) en ARS. */
export function BoxPlotSpendChart({
  sampleSize,
  p25Cents,
  medianCents,
  p75Cents,
  avgCents,
}: {
  sampleSize: number;
  p25Cents: number | null;
  medianCents: number | null;
  p75Cents: number | null;
  avgCents: number | null;
}) {
  if (sampleSize === 0 || medianCents === null || p25Cents === null || p75Cents === null) {
    return (
      <p className="text-sm text-ink-muted">No hay datos de gasto por persona en el período.</p>
    );
  }

  const minVal = Math.max(0, p25Cents * 0.7);
  const maxVal = Math.max(p75Cents * 1.25, (avgCents ?? p75Cents) * 1.1, minVal + 100);
  const xFor = (cents: number) => 24 + ((cents - minVal) / (maxVal - minVal)) * 512;

  const xP25 = xFor(p25Cents);
  const xMed = xFor(medianCents);
  const xP75 = xFor(p75Cents);
  const xAvg = avgCents !== null ? xFor(avgCents) : null;

  return (
    <div className="flex flex-col gap-3">
      <svg
        viewBox="0 0 560 90"
        role="img"
        aria-label={`Distribución de gasto por persona: mediana ${arsFmt.format(medianCents / 100)}`}
        className="h-auto w-full"
      >
        <line x1="24" y1="45" x2="536" y2="45" stroke="var(--color-line-muted)" strokeWidth="2" />
        <line x1={xP25} y1="45" x2={xP75} y2="45" stroke="var(--color-ink)" strokeWidth="2" />
        <rect
          x={xP25}
          y="23"
          width={Math.max(8, xP75 - xP25)}
          height="44"
          fill="var(--color-blue-soft)"
          stroke="var(--color-ink)"
          strokeWidth="2"
        />
        <line x1={xMed} y1="19" x2={xMed} y2="71" stroke="var(--color-ink)" strokeWidth="3.5" />
        {xAvg !== null && (
          <polygon
            points={`${xAvg},33 ${xAvg + 8},45 ${xAvg},57 ${xAvg - 8},45`}
            fill="var(--color-orange)"
            stroke="var(--color-ink)"
            strokeWidth="1.5"
          />
        )}
      </svg>

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div className="rounded-sm border-2 border-ink bg-sunken p-2">
          <dt className="text-xs text-ink-muted">Percentil 25</dt>
          <dd className="font-mono font-bold">{arsFmt.format(p25Cents / 100)}</dd>
        </div>
        <div className="rounded-sm border-2 border-ink bg-blue-soft p-2">
          <dt className="text-xs text-ink-muted">Mediana (típico)</dt>
          <dd className="font-mono font-bold">{arsFmt.format(medianCents / 100)}</dd>
        </div>
        <div className="rounded-sm border-2 border-ink bg-sunken p-2">
          <dt className="text-xs text-ink-muted">Percentil 75</dt>
          <dd className="font-mono font-bold">{arsFmt.format(p75Cents / 100)}</dd>
        </div>
        <div className="rounded-sm border-2 border-ink bg-orange-soft p-2">
          <dt className="text-xs text-ink-muted">Promedio ({sampleSize} resp.)</dt>
          <dd className="font-mono font-bold">
            {avgCents === null ? '—' : arsFmt.format(avgCents / 100)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** Tabla-heatmap de cohortes mensuales de retención. */
export function CohortRetentionTable({
  cohorts,
}: {
  cohorts: readonly {
    cohortMonth: string;
    cohortSize: number;
    retention: readonly { monthOffset: number; retainedCustomers: number; retentionPct: number }[];
  }[];
}) {
  if (cohorts.length === 0) {
    return (
      <p className="text-sm text-ink-muted">Todavía no hay cohortes mensuales para comparar.</p>
    );
  }

  const maxOffset = Math.max(0, ...cohorts.flatMap((c) => c.retention.map((r) => r.monthOffset)));
  const offsets = Array.from({ length: maxOffset + 1 }, (_, i) => i);

  const cellClass = (pct: number) => {
    if (pct >= 50) return 'bg-blue text-paper font-bold';
    if (pct >= 25) return 'bg-blue-soft text-ink font-semibold';
    if (pct > 0) return 'bg-sunken text-ink';
    return 'bg-paper text-ink-muted';
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-120 border-collapse text-center text-sm">
        <caption className="sr-only">Retención de clientes por cohorte mensual</caption>
        <thead className="bg-sunken">
          <tr>
            <th scope="col" className="border border-ink p-2 text-left">
              Cohorte
            </th>
            <th scope="col" className="border border-ink p-2 text-right">
              Clientes
            </th>
            {offsets.map((offset) => (
              <th key={offset} scope="col" className="border border-ink p-2 font-mono">
                {offset === 0 ? 'Mes 0' : `M+${offset}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {cohorts.map((cohort) => {
            const byOffset = new Map(cohort.retention.map((r) => [r.monthOffset, r]));
            return (
              <tr key={cohort.cohortMonth}>
                <th scope="row" className="border border-ink p-2 text-left font-mono">
                  {cohort.cohortMonth}
                </th>
                <td className="border border-ink p-2 text-right font-mono">
                  {intFmt.format(cohort.cohortSize)}
                </td>
                {offsets.map((offset) => {
                  const entry = byOffset.get(offset);
                  if (!entry) {
                    return (
                      <td key={offset} className="border border-ink p-2 font-mono text-ink-muted">
                        —
                      </td>
                    );
                  }
                  return (
                    <td
                      key={offset}
                      title={`${intFmt.format(entry.retainedCustomers)} clientes (${decFmt.format(entry.retentionPct)} %)`}
                      className={cn(
                        'border border-ink p-2 font-mono text-xs',
                        cellClass(entry.retentionPct),
                      )}
                    >
                      {decFmt.format(entry.retentionPct)}%
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
