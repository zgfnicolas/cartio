'use client';

import type { MerchantAnalyticsOperationsResponse } from '@cartio/shared';
import { Card } from '@/components/ui/card';
import { DAY_OF_WEEK_FULL } from '@/lib/owner/analytics-filters';
import { HorizontalBarChart, StackedDonutChart, WeeklyHeatmapChart } from './analytics-charts';

const intFmt = new Intl.NumberFormat('es-AR');
const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export function AnalyticsOperationsTab({ data }: { data: MerchantAnalyticsOperationsResponse }) {
  const orderedDays = WEEKDAY_ORDER.map(
    (day) =>
      data.byDayOfWeek.find((d) => d.dayOfWeek === day) ?? {
        dayOfWeek: day,
        visits: 0,
        sharePct: 0,
      },
  );

  return (
    <div className="flex flex-col gap-6">
      <Card className="gap-3">
        <div>
          <h3 className="font-display text-xl font-bold">
            Mapa de calor por día y hora (hora de Argentina)
          </h3>
          <p className="text-sm text-ink-muted">
            Cruzado con tus horarios de apertura configurados para identificar horas pico y franjas
            abiertas con baja demanda.
          </p>
        </div>
        <WeeklyHeatmapChart cells={data.heatmap} />
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Franjas pico</h3>
          {data.peakSlots.length === 0 ? (
            <p className="text-sm text-ink-muted">Todavía no hay visitas suficientes.</p>
          ) : (
            <HorizontalBarChart
              accent="orange"
              items={data.peakSlots.map((slot) => ({
                key: `${slot.dayOfWeek}-${slot.hour}`,
                label: `${DAY_OF_WEEK_FULL[slot.dayOfWeek]} ${String(slot.hour).padStart(2, '0')}:00`,
                value: slot.visits,
                formattedValue: `${intFmt.format(slot.visits)} visitas`,
              }))}
            />
          )}
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Franjas abiertas con menor demanda</h3>
          {data.idleOpenSlots.length === 0 ? (
            <p className="text-sm text-ink-muted">
              Cargá horarios de apertura en Perfil y horarios para detectar horas ociosas.
            </p>
          ) : (
            <HorizontalBarChart
              accent="blue"
              items={data.idleOpenSlots.map((slot) => ({
                key: `idle-${slot.dayOfWeek}-${slot.hour}`,
                label: `${DAY_OF_WEEK_FULL[slot.dayOfWeek]} ${String(slot.hour).padStart(2, '0')}:00`,
                value: slot.visits,
                formattedValue: `${intFmt.format(slot.visits)} visitas`,
              }))}
            />
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Distribución por día de la semana</h3>
          <HorizontalBarChart
            accent="orange"
            items={orderedDays.map((day) => ({
              key: String(day.dayOfWeek),
              label: DAY_OF_WEEK_FULL[day.dayOfWeek] ?? '',
              value: day.visits,
              formattedValue: `${intFmt.format(day.visits)}`,
              secondary: `${decFmt.format(day.sharePct)} %`,
            }))}
          />
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Método de registro en caja</h3>
          <StackedDonutChart
            title="Método de registro en caja"
            slices={[
              {
                key: 'customer_shows',
                label: 'QR del cliente (caja escanea)',
                value: data.byMethod.customerShows,
              },
              {
                key: 'customer_scans',
                label: 'QR del comercio (cliente escanea)',
                value: data.byMethod.customerScans,
              },
            ]}
          />
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Actividad por integrante de caja</h3>
          <HorizontalBarChart
            accent="blue"
            emptyMessage="Sin actividad de caja registrada en el período."
            items={data.byStaff.map((staff) => ({
              key: staff.staffId,
              label: staff.staffShortName,
              value: staff.visitsConfirmed + staff.redemptionsDelivered,
              formattedValue: `${intFmt.format(staff.visitsConfirmed)} visitas`,
              secondary: `${intFmt.format(staff.redemptionsDelivered)} canjes`,
            }))}
          />
        </Card>

        <Card className="gap-3">
          <h3 className="font-display text-lg font-bold">Visitas anuladas (RN-25)</h3>
          <dl className="grid grid-cols-2 gap-3">
            <div className="rounded-sm border-2 border-ink bg-sunken p-3">
              <dt className="text-xs text-ink-muted">Total anuladas</dt>
              <dd className="font-mono text-xl font-bold">
                {intFmt.format(data.voidedSummary.voidedCount)}
              </dd>
            </div>
            <div className="rounded-sm border-2 border-ink bg-sunken p-3">
              <dt className="text-xs text-ink-muted">Tasa sobre registradas</dt>
              <dd className="font-mono text-xl font-bold">
                {decFmt.format(data.voidedSummary.voidedRatePct)} %
              </dd>
            </div>
          </dl>
          {data.voidedSummary.topReasons.length > 0 && (
            <HorizontalBarChart
              accent="error"
              items={data.voidedSummary.topReasons.map((r) => ({
                key: r.reason,
                label: r.reason,
                value: r.count,
              }))}
            />
          )}
        </Card>
      </div>
    </div>
  );
}
