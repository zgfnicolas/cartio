import type { OpeningHours } from '@cartio/shared';
import { Clock } from 'lucide-react';

import { Card } from '@/components/ui/card';
import { groupOpeningHours } from '@/lib/merchant-profile/format';

export type MerchantHoursListProps = {
  openingHours: readonly OpeningHours[];
};

export function MerchantHoursList({ openingHours }: MerchantHoursListProps) {
  // RN-41: franjas agrupadas por día de la semana (0 = Domingo .. 6 = Sábado).
  const openingHoursByDay = groupOpeningHours(openingHours);

  return (
    <Card asChild>
      <section aria-labelledby="merchant-hours-heading" className="gap-3">
        <h2
          id="merchant-hours-heading"
          className="flex items-center gap-2 font-display text-lg font-bold"
        >
          <Clock aria-hidden="true" className="size-5 shrink-0" />
          Horarios
        </h2>

        {openingHours.length === 0 ? (
          <p className="text-sm text-ink-muted">Este comercio todavía no cargó sus horarios.</p>
        ) : (
          <dl className="flex flex-col divide-y divide-line-muted text-sm">
            {openingHoursByDay.map((day) => (
              <div key={day.dayOfWeek} className="flex items-baseline justify-between gap-4 py-1.5">
                <dt className="font-semibold text-ink">{day.label}</dt>
                <dd className="text-right text-ink-muted">
                  {day.ranges.length > 0 ? day.ranges.join(' · ') : 'Cerrado'}
                </dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </Card>
  );
}
