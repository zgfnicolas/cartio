'use client';

import { FormAlert } from '@/components/auth/form-alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { accessDenied } from '@/lib/owner/access-denied';
import { useMerchantMetrics } from '@/lib/owner/use-merchant-metrics';

const dayFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });
const integer = new Intl.NumberFormat('es-AR');
const decimal = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export function OwnerMetrics({ merchantId }: { merchantId: string }) {
  const metrics = useMerchantMetrics(merchantId);
  const data = accessDenied(metrics.error) ? undefined : metrics.data;

  return (
    <section aria-labelledby="merchant-metrics" className="flex flex-col gap-3">
      <h2 id="merchant-metrics" className="font-display text-xl font-bold">
        Últimos 30 días
      </h2>
      <p className="text-sm text-ink-muted">Las visitas anuladas quedan fuera de las métricas.</p>
      {metrics.isPending && (
        <div
          role="status"
          aria-busy="true"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
        >
          <span className="sr-only">Cargando métricas…</span>
          <Skeleton className="h-24 w-full rounded-md" />
          <Skeleton className="h-24 w-full rounded-md" />
          <Skeleton className="h-24 w-full rounded-md" />
          <Skeleton className="h-24 w-full rounded-md" />
        </div>
      )}
      {metrics.isError && (
        <div className="flex flex-col items-start gap-2">
          <FormAlert error={metrics.error} />
          <Button variant="secondary" onClick={() => void metrics.refetch()}>
            Reintentar métricas
          </Button>
        </div>
      )}
      {data && (
        <>
          <p className="text-sm text-ink-muted">
            {dayFormat.format(new Date(data.period.from))} al{' '}
            {dayFormat.format(new Date(data.period.to))}
          </p>
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <dt>Visitas</dt>
              <dd className="font-mono text-2xl">{integer.format(data.visits.total)}</dd>
              <dd className="text-sm">
                Promedio de {decimal.format(data.visits.total / data.period.days)} por día
              </dd>
            </Card>
            <Card>
              <dt>Canjes entregados</dt>
              <dd className="font-mono text-2xl">
                {integer.format(data.redemptions.deliveredCount)}
              </dd>
            </Card>
            <Card>
              <dt>Promedio de 30 días</dt>
              <dd className="font-mono text-2xl">
                {data.reviews.periodAverageScore === null
                  ? 'Sin reseñas'
                  : decimal.format(data.reviews.periodAverageScore)}
              </dd>
              <dd className="text-sm">
                {integer.format(data.reviews.periodReviewCount)} reseñas publicadas en el período
              </dd>
            </Card>
            <Card>
              <dt>Puntuación acumulada</dt>
              <dd className="font-mono text-2xl">
                {data.reviews.cumulativeAverageScore === null
                  ? 'Nuevo'
                  : decimal.format(data.reviews.cumulativeAverageScore)}
              </dd>
              <dd className="text-sm">
                {integer.format(data.reviews.cumulativeReviewCount)} reseñas publicadas en total
              </dd>
            </Card>
          </dl>
          <details className="rounded-md border-2 border-ink bg-paper p-3">
            <summary className="cursor-pointer font-semibold">Visitas por día</summary>
            <table className="mt-3 w-full text-left text-sm">
              <caption className="sr-only">Visitas válidas por día</caption>
              <thead className="bg-sunken">
                <tr>
                  <th scope="col" className="p-2">
                    Día
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Visitas
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.visits.byDay.map(({ date, count }) => (
                  <tr key={date} className="border-b border-line-muted">
                    <th scope="row" className="p-2 font-normal">
                      <time dateTime={date}>{dayFormat.format(new Date(date))}</time>
                      {date === data.period.to && ' · Hoy'}
                    </th>
                    <td className="p-2 text-right font-mono">{integer.format(count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}
