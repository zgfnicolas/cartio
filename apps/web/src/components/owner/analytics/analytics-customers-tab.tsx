'use client';

import type { MerchantAnalyticsCustomersResponse } from '@cartio/shared';
import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { RFM_SEGMENT_LABELS } from '@/lib/owner/analytics-filters';
import { CohortRetentionTable, StackedDonutChart } from './analytics-charts';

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
const dayFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });

export function AnalyticsCustomersTab({ data }: { data: MerchantAnalyticsCustomersResponse }) {
  const { summary, rfmSegments, cohorts, topCustomers } = data;

  return (
    <div className="flex flex-col gap-6">
      <div
        role="note"
        className="flex items-start gap-2 rounded-md border-2 border-ink bg-blue-soft p-3 text-sm text-ink"
      >
        <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
        <p>
          <strong>Privacidad protegida:</strong> por seguridad de tus clientes, este informe utiliza
          alias anónimos (<code>Cliente #1</code>, <code>Cliente #2</code>…) y nunca expone nombres,
          apellidos, emails ni identificadores personales.
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Clientes únicos</dt>
          <dd className="font-mono text-2xl font-bold">{intFmt.format(summary.uniqueCustomers)}</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Clientes nuevos</dt>
          <dd className="font-mono text-2xl font-bold">{intFmt.format(summary.newCustomers)}</dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Recurrentes</dt>
          <dd className="font-mono text-2xl font-bold">
            {intFmt.format(summary.returningCustomers)}
          </dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Tasa de retorno</dt>
          <dd className="font-mono text-2xl font-bold">
            {summary.returningRatePct === null
              ? 'Sin datos'
              : `${decFmt.format(summary.returningRatePct)} %`}
          </dd>
        </Card>
        <Card className="gap-1">
          <dt className="text-xs font-semibold text-ink-muted">Visitas / cliente</dt>
          <dd className="font-mono text-2xl font-bold">
            {summary.avgVisitsPerCustomer === null
              ? 'Sin datos'
              : decFmt.format(summary.avgVisitsPerCustomer)}
          </dd>
          <dd className="text-xs text-ink-muted">
            Mediana:{' '}
            {summary.medianVisitsPerCustomer === null
              ? '—'
              : decFmt.format(summary.medianVisitsPerCustomer)}
          </dd>
        </Card>
      </dl>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Nuevos vs. recurrentes en el período</h3>
          <StackedDonutChart
            title="Nuevos vs recurrentes"
            slices={[
              { key: 'returning', label: 'Recurrentes', value: summary.returningCustomers },
              { key: 'new', label: 'Nuevos en el período', value: summary.newCustomers },
            ]}
          />
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">
            Segmentación histórica de frecuencia y recencia (RFM)
          </h3>
          <StackedDonutChart
            title="Segmentos RFM"
            slices={rfmSegments.map((item) => ({
              key: item.segment,
              label: RFM_SEGMENT_LABELS[item.segment],
              value: item.count,
            }))}
          />
        </Card>
      </div>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">Retención por cohorte mensual</h3>
          <p className="text-sm text-ink-muted">
            Porcentaje de clientes que volvieron en los meses posteriores al mes de su primera
            visita.
          </p>
        </div>
        <CohortRetentionTable cohorts={cohorts} />
      </Card>

      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">
            Quién consumió más (top 25 anónimo en el período)
          </h3>
          <p className="text-sm text-ink-muted">
            Ordenado por visitas en el período, visitas históricas, canjes entregados y última
            visita.
          </p>
        </div>

        {topCustomers.length === 0 ? (
          <p className="text-sm text-ink-muted">Sin actividad de clientes en este período.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-165 text-left text-sm">
              <caption className="sr-only">Ranking anónimo de clientes con mayor actividad</caption>
              <thead className="bg-sunken">
                <tr>
                  <th scope="col" className="p-2">
                    #
                  </th>
                  <th scope="col" className="p-2">
                    Cliente
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Visitas período
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Históricas
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Canjes (hist.)
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Sellos vigentes
                  </th>
                  <th scope="col" className="p-2 text-right">
                    Gasto prom. (hist.)
                  </th>
                  <th scope="col" className="p-2">
                    Última visita
                  </th>
                  <th scope="col" className="p-2">
                    Segmento
                  </th>
                </tr>
              </thead>
              <tbody>
                {topCustomers.map((customer) => (
                  <tr key={customer.rank} className="border-b border-line-muted">
                    <td className="p-2 font-mono">{customer.rank}</td>
                    <th scope="row" className="p-2 font-semibold">
                      {customer.anonymousLabel}
                    </th>
                    <td className="p-2 text-right font-mono">
                      {intFmt.format(customer.visitsInPeriod)}
                    </td>
                    <td className="p-2 text-right font-mono">
                      {intFmt.format(customer.totalVisits)}
                    </td>
                    <td className="p-2 text-right font-mono">
                      {intFmt.format(customer.redemptionsDelivered)}
                    </td>
                    <td className="p-2 text-right font-mono">
                      {intFmt.format(customer.activeStamps)}
                    </td>
                    <td className="p-2 text-right font-mono">
                      {customer.avgSpendCents === null
                        ? '—'
                        : arsFmt.format(customer.avgSpendCents / 100)}
                    </td>
                    <td className="p-2 font-mono text-xs">
                      {dayFormat.format(new Date(customer.lastVisitDate))}
                    </td>
                    <td className="p-2">
                      <Badge variant="tag">{RFM_SEGMENT_LABELS[customer.segment]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
