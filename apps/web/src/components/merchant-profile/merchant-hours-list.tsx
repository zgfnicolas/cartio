import type { OpeningHours } from '@cartio/shared';

import { groupOpeningHours } from '@/lib/merchant-profile/format';

export type MerchantHoursListProps = {
  openingHours: readonly OpeningHours[];
};

/** La semana entera, día por día; va dentro de "Ver todos los horarios" de la ficha. */
export function MerchantHoursList({ openingHours }: MerchantHoursListProps) {
  // RN-41: franjas agrupadas por día de la semana (0 = Domingo .. 6 = Sábado).
  const openingHoursByDay = groupOpeningHours(openingHours);

  return (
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
  );
}
