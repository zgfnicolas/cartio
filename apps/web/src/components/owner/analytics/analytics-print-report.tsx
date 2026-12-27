'use client';

import type { FullAnalyticsReport } from '@/lib/owner/analytics-export';
import { describeActiveFilters, type AnalyticsFilterState } from '@/lib/owner/analytics-filters';
import { AnalyticsCustomersTab } from './analytics-customers-tab';
import { AnalyticsDiagnosisTab } from './analytics-diagnosis-tab';
import { AnalyticsLoyaltyTab } from './analytics-loyalty-tab';
import { AnalyticsOperationsTab } from './analytics-operations-tab';
import { AnalyticsOverviewTab } from './analytics-overview-tab';

const dayFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });
const dateTimeFormat = (timeZone: string) =>
  new Intl.DateTimeFormat('es-AR', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  });

export function AnalyticsPrintReport({
  merchantId,
  merchantName,
  filters,
  report,
}: {
  merchantId: string;
  merchantName: string;
  filters: AnalyticsFilterState;
  report: FullAnalyticsReport;
}) {
  const { period, previousPeriod, timeZone, generatedAt } = report.overview.meta;
  const activeFilterLabels = describeActiveFilters(filters);

  return (
    <div
      data-testid="analytics-print-report"
      className="print-report hidden print:flex print:flex-col print:gap-6"
    >
      <header className="flex flex-col gap-1.5 border-b-2 border-ink pb-3">
        <h2 className="font-display text-2xl font-bold">Informe analítico · {merchantName}</h2>
        <p className="text-xs text-ink">
          Período:{' '}
          <strong>
            {dayFormat.format(new Date(period.from))} al {dayFormat.format(new Date(period.to))}
          </strong>{' '}
          ({period.days} días)
          {previousPeriod &&
            ` · Comparado con ${dayFormat.format(new Date(previousPeriod.from))} al ${dayFormat.format(new Date(previousPeriod.to))}`}
        </p>
        <p className="text-xs text-ink-muted">
          Zona horaria {timeZone} · Generado{' '}
          {dateTimeFormat(timeZone).format(new Date(generatedAt))}
        </p>
        <p className="text-xs text-ink-muted">
          Filtros aplicados:{' '}
          {activeFilterLabels.length > 0
            ? activeFilterLabels.join(' · ')
            : 'Sin filtros adicionales'}
        </p>
        <p className="text-xs text-ink-muted">
          Privacidad: informe agregado con clientes anonimizados (Cliente #N). No incluye nombres
          reales, emails ni identificadores personales.
        </p>
      </header>

      <section className="flex flex-col gap-4">
        <h2 className="border-b-2 border-ink pb-1 font-display text-xl font-bold">
          1. Resumen, KPIs y OKRs
        </h2>
        <AnalyticsOverviewTab merchantId={merchantId} data={report.overview} />
      </section>

      <section className="print-section-break flex flex-col gap-4">
        <h2 className="border-b-2 border-ink pb-1 font-display text-xl font-bold">
          2. Horarios 7×24 y operación de caja
        </h2>
        <AnalyticsOperationsTab data={report.operations} />
      </section>

      <section className="print-section-break flex flex-col gap-4">
        <h2 className="border-b-2 border-ink pb-1 font-display text-xl font-bold">
          3. Clientes anónimos, RFM y cohortes
        </h2>
        <AnalyticsCustomersTab data={report.customers} />
      </section>

      <section className="print-section-break flex flex-col gap-4">
        <h2 className="border-b-2 border-ink pb-1 font-display text-xl font-bold">
          4. Programa de sellos y recompensas
        </h2>
        <AnalyticsLoyaltyTab data={report.loyalty} />
      </section>

      <section className="print-section-break flex flex-col gap-4">
        <h2 className="border-b-2 border-ink pb-1 font-display text-xl font-bold">
          5. Diagnóstico de reseñas, gasto y platos
        </h2>
        <AnalyticsDiagnosisTab data={report.diagnosis} />
      </section>
    </div>
  );
}
