'use client';

import type {
  MealTime,
  MerchantAnalyticsDiagnosisResponse,
  Occasion,
  ServiceMode,
} from '@cartio/shared';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  ASPECT_LABELS,
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  REVIEW_TAG_LABELS,
  SERVICE_MODE_LABELS,
  WAIT_TIME_LABELS,
} from '@/lib/owner/analytics-filters';
import {
  BoxPlotSpendChart,
  HorizontalBarChart,
  RadarAspectsChart,
  StackedDonutChart,
} from './analytics-charts';

const intFmt = new Intl.NumberFormat('es-AR');
const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function AnalyticsDiagnosisTab({ data }: { data: MerchantAnalyticsDiagnosisResponse }) {
  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Reseñas en el período</dt>
          <dd className="font-mono text-2xl font-bold">{intFmt.format(data.reviewCount)}</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Promedio general</dt>
          <dd className="font-mono text-2xl font-bold">
            {data.overallAverage === null ? 'Sin datos' : `${decFmt.format(data.overallAverage)} ★`}
          </dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Volvería al comercio</dt>
          <dd className="font-mono text-2xl font-bold">
            {data.wouldReturnRatePct === null
              ? 'Sin datos'
              : `${decFmt.format(data.wouldReturnRatePct)} %`}
          </dd>
          <dd className="text-xs text-ink-muted">
            Base: {intFmt.format(data.wouldReturnSampleSize)}
          </dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Tasa de respuesta del dueño</dt>
          <dd className="font-mono text-2xl font-bold">
            {data.ownerReplies.replyRatePct === null
              ? 'Sin datos'
              : `${decFmt.format(data.ownerReplies.replyRatePct)} %`}
          </dd>
          <dd className="text-xs text-ink-muted">
            {intFmt.format(data.ownerReplies.unansweredCount)} sin responder
            {data.ownerReplies.medianReplyHours !== null &&
              ` · Mediana ${decFmt.format(data.ownerReplies.medianReplyHours)} h`}
          </dd>
        </Card>
      </dl>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Distribución de estrellas</h3>
          <HorizontalBarChart
            accent="mustard"
            items={data.scoreDistribution.map((row) => ({
              key: String(row.score),
              label: `${row.score} ${row.score === 1 ? 'estrella' : 'estrellas'}`,
              value: row.count,
              formattedValue: `${intFmt.format(row.count)}`,
              secondary: `${decFmt.format(row.sharePct)} %`,
            }))}
          />
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Impacto del tiempo de espera</h3>
          {data.waitTimeImpact.length === 0 ? (
            <p className="text-sm text-ink-muted">Todavía no hay reseñas con espera informada.</p>
          ) : (
            <HorizontalBarChart
              accent="blue"
              maxValue={5}
              items={data.waitTimeImpact.map((w) => ({
                key: w.waitTime,
                label: WAIT_TIME_LABELS[w.waitTime],
                value: w.avgOverall ?? 0,
                formattedValue:
                  w.avgOverall === null ? 'Sin datos' : `${decFmt.format(w.avgOverall)} ★`,
                secondary: `${intFmt.format(w.count)} res.${w.wouldReturnRatePct !== null ? ` · ${decFmt.format(w.wouldReturnRatePct)}% volvería` : ''}`,
              }))}
            />
          )}
        </Card>
      </div>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">Radar de aspectos de experiencia</h3>
          <p className="text-sm text-ink-muted">
            Detecta exactamente qué dimensión impulsa o frena la puntuación general.
          </p>
        </div>
        <RadarAspectsChart
          aspects={data.aspects.map((a) => ({
            label: ASPECT_LABELS[a.aspect],
            average: a.average,
            count: a.count,
          }))}
        />
      </Card>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">Distribución del gasto por persona</h3>
          <p className="text-sm text-ink-muted">
            Mediana y cuartiles para evitar distorsiones por valores extremos.
          </p>
        </div>
        <BoxPlotSpendChart {...data.spendDistribution} />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Por momento</h3>
          <StackedDonutChart
            title="Momento del día"
            slices={data.byMealTime.map((item) => ({
              key: item.key,
              label: MEAL_TIME_LABELS[item.key as MealTime] ?? item.key,
              value: item.count,
              hint: item.avgOverall !== null ? `${decFmt.format(item.avgOverall)} ★` : undefined,
            }))}
          />
        </Card>
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Por modalidad</h3>
          <StackedDonutChart
            title="Modalidad de servicio"
            slices={data.byServiceMode.map((item) => ({
              key: item.key,
              label: SERVICE_MODE_LABELS[item.key as ServiceMode] ?? item.key,
              value: item.count,
              hint: item.avgOverall !== null ? `${decFmt.format(item.avgOverall)} ★` : undefined,
            }))}
          />
        </Card>
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Por ocasión</h3>
          <StackedDonutChart
            title="Ocasión de visita"
            slices={data.byOccasion.map((item) => ({
              key: item.key,
              label: OCCASION_LABELS[item.key as Occasion] ?? item.key,
              value: item.count,
              hint: item.avgOverall !== null ? `${decFmt.format(item.avgOverall)} ★` : undefined,
            }))}
          />
        </Card>
      </div>

      <Card className="gap-3">
        <h3 className="font-display text-lg font-bold">Etiquetas más mencionadas</h3>
        <HorizontalBarChart
          accent="orange"
          emptyMessage="Sin etiquetas registradas en este período."
          items={data.topTags.map((item) => ({
            key: item.tag,
            label: REVIEW_TAG_LABELS[item.tag],
            value: item.count,
            formattedValue: `${intFmt.format(item.count)} menciones`,
            secondary:
              item.avgOverall !== null ? `${decFmt.format(item.avgOverall)} ★ promedio` : undefined,
          }))}
        />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Platos mejor puntuados</h3>
          <HorizontalBarChart
            accent="blue"
            maxValue={5}
            emptyMessage="Todavía no hay platos del menú reseñados en este período."
            items={data.topMenuItems.map((item) => ({
              key: item.menuItemId,
              label: `${item.name} (${item.categoryName})`,
              value: item.avgScore,
              formattedValue: `${decFmt.format(item.avgScore)} ★`,
              secondary: `${intFmt.format(item.reviewCount)} res. · ${decFmt.format(item.recommendRatePct)}% recom.`,
            }))}
          />
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">
            Platos para revisar (puntaje ≤ 3,5 o recomendación &lt; 60 %)
          </h3>
          <HorizontalBarChart
            accent="error"
            maxValue={5}
            emptyMessage="Ningún plato presenta puntaje de alerta en este período."
            items={data.alertMenuItems.map((item) => ({
              key: item.menuItemId,
              label: `${item.name} (${item.categoryName})`,
              value: item.avgScore,
              formattedValue: `${decFmt.format(item.avgScore)} ★`,
              secondary: `${intFmt.format(item.reviewCount)} res. · ${decFmt.format(item.recommendRatePct)}% recom.`,
            }))}
          />
        </Card>
      </div>

      {data.customMenuItemMentions.length > 0 && (
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">
            Productos pedidos fuera de carta (anonimizados)
          </h3>
          <div className="flex flex-wrap gap-2">
            {data.customMenuItemMentions.map((mention) => (
              <Badge key={mention.nameRedacted} variant="tag">
                {mention.nameRedacted} · {intFmt.format(mention.count)} (
                {decFmt.format(mention.avgScore)} ★)
              </Badge>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
