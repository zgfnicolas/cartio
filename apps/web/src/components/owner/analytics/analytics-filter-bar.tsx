'use client';

import {
  mealTimeSchema,
  merchantAnalyticsCustomerSegmentSchema,
  merchantAnalyticsGranularitySchema,
  merchantAnalyticsPresetSchema,
  occasionSchema,
  serviceModeSchema,
  visitMethodSchema,
  waitTimeSchema,
  type MerchantAnalyticsGranularity,
  type MerchantAnalyticsPreset,
} from '@cartio/shared';
import { Filter, RotateCcw } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  clearAdvancedFilters,
  countActiveAdvancedFilters,
  CUSTOMER_SEGMENT_LABELS,
  DAY_OF_WEEK_FULL,
  isValidCustomRange,
  MEAL_TIME_LABELS,
  OCCASION_LABELS,
  PRESET_LABELS,
  SERVICE_MODE_LABELS,
  todayInArgentina,
  VISIT_METHOD_LABELS,
  WAIT_TIME_LABELS,
  type AnalyticsFilterState,
} from '@/lib/owner/analytics-filters';
import { useMerchantStaff } from '@/lib/owner/use-merchant-staff';
import { useOwnerMenu } from '@/lib/owner/use-owner-menu';

const GRANULARITY_LABELS: Record<MerchantAnalyticsGranularity, string> = {
  auto: 'Automática',
  day: 'Por día',
  week: 'Por semana',
  month: 'Por mes',
};

const selectClass =
  'min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2 text-base text-ink';

export function AnalyticsFilterBar({
  merchantId,
  filters,
  onChange,
}: {
  merchantId: string;
  filters: AnalyticsFilterState;
  onChange: (next: AnalyticsFilterState) => void;
}) {
  const [showAdvanced, setShowAdvanced] = useState(() => countActiveAdvancedFilters(filters) > 0);
  const [customFrom, setCustomFrom] = useState(filters.from ?? '');
  const [customTo, setCustomTo] = useState(filters.to ?? '');
  const [rangeError, setRangeError] = useState<string>();

  const staffQuery = useMerchantStaff(merchantId, showAdvanced);
  const menuQuery = useOwnerMenu(merchantId, showAdvanced);

  const activeAdvanced = countActiveAdvancedFilters(filters);
  const staffList = staffQuery.list.data?.staff ?? [];
  const categories = menuQuery.menu.data?.categories ?? [];

  function handlePresetSelect(preset: MerchantAnalyticsPreset) {
    setRangeError(undefined);
    if (preset === 'custom') {
      const today = todayInArgentina();
      const from = customFrom || filters.from || today;
      const to = customTo || filters.to || today;
      setCustomFrom(from);
      setCustomTo(to);
      if (isValidCustomRange(from, to)) {
        onChange({ ...filters, preset: 'custom', from, to });
      } else {
        onChange({ ...filters, preset: 'custom', from: today, to: today });
      }
      return;
    }
    onChange({ ...filters, preset, from: undefined, to: undefined });
  }

  function applyCustomRange(event: FormEvent) {
    event.preventDefault();
    if (!isValidCustomRange(customFrom, customTo)) {
      setRangeError('Indicá un rango válido de hasta 366 días.');
      return;
    }
    setRangeError(undefined);
    onChange({ ...filters, preset: 'custom', from: customFrom, to: customTo });
  }

  return (
    <Card className="gap-3">
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Período de análisis"
      >
        {merchantAnalyticsPresetSchema.options.map((preset) => (
          <Chip
            key={preset}
            selected={filters.preset === preset}
            onClick={() => handlePresetSelect(preset)}
          >
            {PRESET_LABELS[preset]}
          </Chip>
        ))}
      </div>

      {filters.preset === 'custom' && (
        <form
          onSubmit={applyCustomRange}
          className="flex flex-wrap items-end gap-3 rounded-sm border-2 border-ink bg-sunken p-3"
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor="analytics-from">Desde</Label>
            <Input
              id="analytics-from"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              required
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="analytics-to">Hasta</Label>
            <Input
              id="analytics-to"
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              required
            />
          </div>
          <Button type="submit" variant="blue">
            Aplicar fechas
          </Button>
          {rangeError && <p className="text-sm font-semibold text-error">{rangeError}</p>}
        </form>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-muted pt-3">
        <div className="flex flex-wrap items-center gap-3">
          <Chip
            selected={filters.compare === 'previous_period'}
            onClick={() =>
              onChange({
                ...filters,
                compare: filters.compare === 'previous_period' ? 'none' : 'previous_period',
              })
            }
          >
            Comparar con período anterior
          </Chip>

          <div className="flex items-center gap-2">
            <Label htmlFor="analytics-granularity" className="text-xs whitespace-nowrap">
              Agrupar:
            </Label>
            <select
              id="analytics-granularity"
              value={filters.granularity}
              onChange={(e) => {
                const parsed = merchantAnalyticsGranularitySchema.safeParse(e.target.value);
                if (parsed.success) onChange({ ...filters, granularity: parsed.data });
              }}
              className="min-h-11 rounded-sm border-2 border-ink bg-paper px-2.5 text-base"
            >
              {merchantAnalyticsGranularitySchema.options.map((g) => (
                <option key={g} value={g}>
                  {GRANULARITY_LABELS[g]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeAdvanced > 0 && (
            <Button variant="secondary" onClick={() => onChange(clearAdvancedFilters(filters))}>
              <RotateCcw aria-hidden="true" />
              Limpiar filtros ({activeAdvanced})
            </Button>
          )}
          <Button
            variant="secondary"
            aria-expanded={showAdvanced}
            onClick={() => setShowAdvanced((open) => !open)}
          >
            <Filter aria-hidden="true" />
            Filtros avanzados
            {activeAdvanced > 0 && <Badge variant="tag">{activeAdvanced}</Badge>}
          </Button>
        </div>
      </div>

      {showAdvanced && (
        <div className="grid grid-cols-1 gap-3 border-t border-line-muted pt-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-customer-segment">Segmento de cliente</Label>
            <select
              id="filter-customer-segment"
              className={selectClass}
              value={filters.customerSegment}
              onChange={(e) => {
                const parsed = merchantAnalyticsCustomerSegmentSchema.safeParse(e.target.value);
                if (parsed.success) onChange({ ...filters, customerSegment: parsed.data });
              }}
            >
              {merchantAnalyticsCustomerSegmentSchema.options.map((seg) => (
                <option key={seg} value={seg}>
                  {CUSTOMER_SEGMENT_LABELS[seg]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-day-of-week">Día de la semana</Label>
            <select
              id="filter-day-of-week"
              className={selectClass}
              value={filters.dayOfWeek !== undefined ? String(filters.dayOfWeek) : ''}
              onChange={(e) =>
                onChange({
                  ...filters,
                  dayOfWeek: e.target.value === '' ? undefined : Number(e.target.value),
                })
              }
            >
              <option value="">Todos los días</option>
              {DAY_OF_WEEK_FULL.map((label, idx) => (
                <option key={label} value={idx}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-method">Método de visita (QR)</Label>
            <select
              id="filter-method"
              className={selectClass}
              value={filters.method ?? ''}
              onChange={(e) => {
                const parsed = visitMethodSchema.safeParse(e.target.value);
                onChange({ ...filters, method: parsed.success ? parsed.data : undefined });
              }}
            >
              <option value="">Ambos métodos</option>
              {visitMethodSchema.options.map((method) => (
                <option key={method} value={method}>
                  {VISIT_METHOD_LABELS[method]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-staff">Miembro de caja</Label>
            <select
              id="filter-staff"
              className={selectClass}
              value={filters.staffId ?? ''}
              onChange={(e) => onChange({ ...filters, staffId: e.target.value || undefined })}
            >
              <option value="">Todo el equipo</option>
              {staffList.map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.name}
                </option>
              ))}
            </select>
            {staffQuery.list.isPending && (
              <div role="status" aria-busy="true" className="mt-1">
                <span className="sr-only">Cargando equipo…</span>
                <Skeleton className="h-3.5 w-28" />
              </div>
            )}
            {staffQuery.list.isError && (
              <p className="text-xs text-error">No pudimos cargar el equipo.</p>
            )}
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-meal-time">Momento del día</Label>
            <select
              id="filter-meal-time"
              className={selectClass}
              value={filters.mealTime ?? ''}
              onChange={(e) => {
                const parsed = mealTimeSchema.safeParse(e.target.value);
                onChange({ ...filters, mealTime: parsed.success ? parsed.data : undefined });
              }}
            >
              <option value="">Todos los momentos</option>
              {mealTimeSchema.options.map((mt) => (
                <option key={mt} value={mt}>
                  {MEAL_TIME_LABELS[mt]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-service-mode">Modalidad</Label>
            <select
              id="filter-service-mode"
              className={selectClass}
              value={filters.serviceMode ?? ''}
              onChange={(e) => {
                const parsed = serviceModeSchema.safeParse(e.target.value);
                onChange({ ...filters, serviceMode: parsed.success ? parsed.data : undefined });
              }}
            >
              <option value="">Todas las modalidades</option>
              {serviceModeSchema.options.map((sm) => (
                <option key={sm} value={sm}>
                  {SERVICE_MODE_LABELS[sm]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-occasion">Ocasión</Label>
            <select
              id="filter-occasion"
              className={selectClass}
              value={filters.occasion ?? ''}
              onChange={(e) => {
                const parsed = occasionSchema.safeParse(e.target.value);
                onChange({ ...filters, occasion: parsed.success ? parsed.data : undefined });
              }}
            >
              <option value="">Todas las ocasiones</option>
              {occasionSchema.options.map((occ) => (
                <option key={occ} value={occ}>
                  {OCCASION_LABELS[occ]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-wait-time">Tiempo de espera</Label>
            <select
              id="filter-wait-time"
              className={selectClass}
              value={filters.waitTime ?? ''}
              onChange={(e) => {
                const parsed = waitTimeSchema.safeParse(e.target.value);
                onChange({ ...filters, waitTime: parsed.success ? parsed.data : undefined });
              }}
            >
              <option value="">Cualquier espera</option>
              {waitTimeSchema.options.map((wt) => (
                <option key={wt} value={wt}>
                  {WAIT_TIME_LABELS[wt]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <Label htmlFor="filter-category">Categoría del menú</Label>
            <select
              id="filter-category"
              className={selectClass}
              value={filters.categoryId ?? ''}
              onChange={(e) => onChange({ ...filters, categoryId: e.target.value || undefined })}
            >
              <option value="">Todas las categorías</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            {menuQuery.menu.isPending && (
              <div role="status" aria-busy="true" className="mt-1">
                <span className="sr-only">Cargando categorías…</span>
                <Skeleton className="h-3.5 w-32" />
              </div>
            )}
            {menuQuery.menu.isError && (
              <p className="text-xs text-error">No pudimos cargar las categorías.</p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
