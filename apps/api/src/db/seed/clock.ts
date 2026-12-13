import { businessDateAt } from '../../lib/business-date.ts';

// Argentina no tiene horario de verano desde 2009: la hora local es UTC-3 todo el año. La zona
// de negocio (`BUSINESS_TZ`, RN-40) se usa para calcular el día; este corrimiento solo arma el
// instante de una hora local concreta.
const AR_UTC_OFFSET_HOURS = 3;

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export interface SeedClock {
  now: Date;
  /** Día de negocio de hoy (`YYYY-MM-DD`). */
  today: string;
  /** Instante de la hora local `hour:minute` de hace `daysAgo` días de negocio. */
  localInstant(daysAgo: number, hour: number, minute: number): Date;
  /** Día de negocio en que cae un instante (RN-40). */
  businessDate(instant: Date): string;
  /** Hora local (0 a 23) de un instante. */
  localHour(instant: Date): number;
  /** Días enteros entre un instante y ahora. */
  daysSince(instant: Date): number;
}

export function createClock(now: Date, timeZone: string): SeedClock {
  const today = businessDateAt(now, timeZone);
  const [year, month, day] = today.split('-').map(Number) as [number, number, number];
  return {
    now,
    today,
    localInstant: (daysAgo, hour, minute) =>
      new Date(Date.UTC(year, month - 1, day - daysAgo, hour + AR_UTC_OFFSET_HOURS, minute)),
    businessDate: (instant) => businessDateAt(instant, timeZone),
    localHour: (instant) =>
      Number(
        new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(
          instant,
        ),
      ),
    daysSince: (instant) => Math.floor((now.getTime() - instant.getTime()) / DAY),
  };
}

export const addMs = (date: Date, ms: number): Date => new Date(date.getTime() + ms);
