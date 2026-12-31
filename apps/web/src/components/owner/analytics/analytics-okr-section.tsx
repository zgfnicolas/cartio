'use client';

import {
  MERCHANT_METRICS_CATALOG,
  MERCHANT_OKR_METRIC_KEYS,
  upsertMerchantOkrTargetsRequestSchema,
  type MerchantOkrMetricKey,
  type OkrProgress,
} from '@cartio/shared';
import { Target } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import { FormAlert } from '@/components/auth/form-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { OKR_KEY_UNITS, OKR_PERIOD_LABELS, OKR_STATUS_LABELS } from '@/lib/owner/analytics-filters';
import { useUpdateMerchantOkrGoals } from '@/lib/owner/use-merchant-analytics';
import { cn } from '@/lib/utils';

const decFmt = new Intl.NumberFormat('es-AR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const intFmt = new Intl.NumberFormat('es-AR');

function formatOkrValue(metricKey: MerchantOkrMetricKey, value: number | null): string {
  if (value === null) return 'Sin datos';
  if (metricKey === 'visits_total') return `${intFmt.format(value)} visitas`;
  if (metricKey === 'average_score') return `${decFmt.format(value)} ★`;
  return `${decFmt.format(value)} %`;
}

const STATUS_BADGE_CLASS: Record<OkrProgress['status'], string> = {
  achieved: 'bg-success text-paper',
  on_track: 'bg-blue-soft text-ink',
  at_risk: 'bg-orange-soft text-ink',
  no_data: 'bg-sunken text-ink-muted',
};

const BAR_FILL_CLASS: Record<OkrProgress['status'], string> = {
  achieved: 'bg-success',
  on_track: 'bg-blue',
  at_risk: 'bg-orange',
  no_data: 'bg-sunken',
};

function hasHorizonMismatch(okr: OkrProgress, periodDays?: number): boolean {
  if (periodDays === undefined || okr.metricKey !== 'visits_total') return false;
  if (okr.periodKind === 'monthly') return periodDays < 28 || periodDays > 31;
  return periodDays < 89 || periodDays > 92;
}

export function AnalyticsOkrSection({
  merchantId,
  okrs,
  periodDays,
}: {
  merchantId: string;
  okrs: readonly OkrProgress[];
  periodDays?: number | undefined;
}) {
  const [editing, setEditing] = useState(false);
  const okrsHeadingId = useId();

  const grouped = new Map<string, OkrProgress[]>();
  for (const okr of okrs) {
    const list = grouped.get(okr.objective) ?? [];
    list.push(okr);
    grouped.set(okr.objective, list);
  }

  return (
    <section aria-labelledby={okrsHeadingId} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id={okrsHeadingId} className="font-display text-xl font-bold">
            Objetivos y resultados clave (OKRs)
          </h3>
          <p className="text-sm text-ink-muted">
            Seguimiento del período actual frente a tus metas configuradas o sugeridas.
          </p>
        </div>
        <Button variant="secondary" onClick={() => setEditing(true)} className="no-print">
          <Target aria-hidden="true" />
          Editar metas OKR
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {[...grouped.entries()].map(([objective, items]) => (
          <Card key={objective} className="gap-3">
            <h4 className="font-display text-lg font-bold">{objective}</h4>
            <ul className="flex flex-col gap-3" role="list">
              {items.map((okr) => {
                const widthPct = Math.max(0, Math.min(100, okr.progressPct ?? 0));
                return (
                  <li
                    key={okr.metricKey}
                    className="flex flex-col gap-1.5 border-t border-line-muted pt-2.5 first:border-t-0 first:pt-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold">{okr.label}</span>
                      <Badge className={STATUS_BADGE_CLASS[okr.status]}>
                        {OKR_STATUS_LABELS[okr.status]}
                      </Badge>
                    </div>
                    <div className="flex items-baseline justify-between gap-2 text-xs text-ink-muted">
                      <span className="font-mono text-ink">
                        {formatOkrValue(okr.metricKey, okr.currentValue)} /{' '}
                        {formatOkrValue(okr.metricKey, okr.targetValue)}
                      </span>
                      <span>
                        {OKR_PERIOD_LABELS[okr.periodKind]}
                        {okr.isCustomTarget ? ' · Propia' : ' · Sugerida'}
                        {hasHorizonMismatch(okr, periodDays) &&
                          ` · Rango filtrado: ${periodDays} días`}
                      </span>
                    </div>
                    <div className="h-3.5 w-full overflow-hidden rounded-sm border-2 border-ink bg-sunken">
                      <div
                        className={cn('h-full border-r-2 border-ink', BAR_FILL_CLASS[okr.status])}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>

      {editing && (
        <EditOkrTargetsDialog
          merchantId={merchantId}
          okrs={okrs}
          onClose={() => setEditing(false)}
        />
      )}
    </section>
  );
}

function EditOkrTargetsDialog({
  merchantId,
  okrs,
  onClose,
}: {
  merchantId: string;
  okrs: readonly OkrProgress[];
  onClose: () => void;
}) {
  const updateGoals = useUpdateMerchantOkrGoals(merchantId);
  const [formError, setFormError] = useState<string>();
  const [draft, setDraft] = useState(
    () =>
      Object.fromEntries(
        MERCHANT_OKR_METRIC_KEYS.map((key) => {
          const current = okrs.find((o) => o.metricKey === key);
          return [
            key,
            {
              targetValue: String(
                current?.targetValue ?? MERCHANT_METRICS_CATALOG[key].defaultTarget,
              ),
              periodKind: current?.periodKind ?? ('monthly' as const),
            },
          ];
        }),
      ) as Record<
        MerchantOkrMetricKey,
        { targetValue: string; periodKind: 'monthly' | 'quarterly' }
      >,
  );

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(undefined);

    const targets = MERCHANT_OKR_METRIC_KEYS.map((metricKey) => ({
      metricKey,
      targetValue: Number(draft[metricKey].targetValue),
      periodKind: draft[metricKey].periodKind,
    }));

    const parsed = upsertMerchantOkrTargetsRequestSchema.safeParse({ targets });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? 'Revisá los valores ingresados');
      return;
    }

    updateGoals.mutate(parsed.data, { onSuccess: onClose });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-160">
        <DialogHeader>
          <DialogTitle>Configurar metas OKR</DialogTitle>
          <DialogDescription>
            Ajustá los objetivos propios de tu comercio para evaluar el avance en el tablero.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          {formError && <p className="text-sm font-semibold text-error">{formError}</p>}
          {updateGoals.isError && <FormAlert error={updateGoals.error} />}

          <div className="flex flex-col gap-3">
            {MERCHANT_OKR_METRIC_KEYS.map((metricKey) => {
              const def = MERCHANT_METRICS_CATALOG[metricKey];
              const row = draft[metricKey];
              return (
                <div
                  key={metricKey}
                  className="grid grid-cols-1 items-end gap-2 rounded-sm border-2 border-ink bg-sunken p-3 sm:grid-cols-[1fr_7.5rem_8.5rem]"
                >
                  <div>
                    <Label htmlFor={`okr-target-${metricKey}`}>{def.label}</Label>
                    <p className="text-xs text-ink-muted">{def.objective}</p>
                  </div>
                  <div className="flex flex-col gap-1">
                    <span className="text-xs font-medium text-ink-muted">
                      Meta ({OKR_KEY_UNITS[metricKey]})
                    </span>
                    <Input
                      id={`okr-target-${metricKey}`}
                      type="number"
                      step={metricKey === 'average_score' ? '0.1' : '1'}
                      min={metricKey === 'average_score' ? '1' : '1'}
                      max={
                        metricKey === 'average_score'
                          ? '5'
                          : metricKey.endsWith('_pct')
                            ? '100'
                            : undefined
                      }
                      value={row.targetValue}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          [metricKey]: { ...prev[metricKey], targetValue: e.target.value },
                        }))
                      }
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor={`okr-period-${metricKey}`} className="text-xs">
                      Horizonte
                    </Label>
                    <select
                      id={`okr-period-${metricKey}`}
                      value={row.periodKind}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          [metricKey]: {
                            ...prev[metricKey],
                            periodKind: e.target.value as 'monthly' | 'quarterly',
                          },
                        }))
                      }
                      className="min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-2.5 text-base"
                    >
                      <option value="monthly">Mensual</option>
                      <option value="quarterly">Trimestral</option>
                    </select>
                  </div>
                </div>
              );
            })}
          </div>

          <DialogFooter>
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" variant="blue" loading={updateGoals.isPending}>
              Guardar metas
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
