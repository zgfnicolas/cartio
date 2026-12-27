import {
  MERCHANT_METRICS_CATALOG,
  MERCHANT_OKR_METRIC_KEYS,
  type MerchantAnalyticsEffectiveGranularity,
  type MerchantAnalyticsQuery,
  type MerchantOkrMetricKey,
  type MerchantRfmSegment,
  type OkrProgress,
} from '@cartio/shared';
import { businessDateAt } from '../../lib/business-date.ts';
import { isOpenNow, type OpeningHourRange } from './merchants-hours.rules.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const ANOMALY_MIN_DAYS = 14;
const ANOMALY_Z_THRESHOLD = 3.0;

export type AnalyticsDateRange = {
  from: string;
  to: string;
  nextDayAfterTo: string;
  days: number;
};

export type ResolvedAnalyticsWindow = {
  period: AnalyticsDateRange;
  previousPeriod: AnalyticsDateRange | null;
  granularity: MerchantAnalyticsEffectiveGranularity;
  buckets: readonly { bucket: string; label: string }[];
  previousBuckets: readonly { bucket: string; label: string }[];
  dailyDates: readonly string[];
};

export type SavedOkrTarget = {
  metricKey: MerchantOkrMetricKey;
  targetValue: number;
  periodKind: 'monthly' | 'quarterly';
  updatedAt: Date | null;
};

export function addCalendarDays(date: string, offsetDays: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

export function diffCalendarDaysInclusive(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

function enumerateDates(from: string, to: string): string[] {
  const count = diffCalendarDaysInclusive(from, to);
  return Array.from({ length: count }, (_, index) => addCalendarDays(from, index));
}

export function isoWeekStart(date: string): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const offsetToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  return addCalendarDays(date, offsetToMonday);
}

function enumerateWeeks(from: string, to: string): { bucket: string; label: string }[] {
  const result: { bucket: string; label: string }[] = [];
  let cursor = isoWeekStart(from);
  while (cursor <= to) {
    result.push({ bucket: cursor, label: `Sem ${cursor.slice(5)}` });
    cursor = addCalendarDays(cursor, 7);
  }
  return result;
}

function enumerateMonths(from: string, to: string): { bucket: string; label: string }[] {
  const result: { bucket: string; label: string }[] = [];
  let [year = 0, month = 1] = from.slice(0, 7).split('-').map(Number);
  const endYm = to.slice(0, 7);
  while (`${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}` <= endYm) {
    const ym = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
    result.push({ bucket: `${ym}-01`, label: ym });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return result;
}

function buildBuckets(
  from: string,
  to: string,
  granularity: MerchantAnalyticsEffectiveGranularity,
): { bucket: string; label: string }[] {
  if (granularity === 'day') {
    return enumerateDates(from, to).map((date) => ({ bucket: date, label: date.slice(5) }));
  }
  if (granularity === 'week') return enumerateWeeks(from, to);
  return enumerateMonths(from, to);
}

function resolveRangeFromPreset(
  query: Pick<MerchantAnalyticsQuery, 'preset' | 'from' | 'to'>,
  today: string,
): { from: string; to: string } {
  switch (query.preset) {
    case '7d':
      return { from: addCalendarDays(today, -6), to: today };
    case '30d':
      return { from: addCalendarDays(today, -29), to: today };
    case '90d':
      return { from: addCalendarDays(today, -89), to: today };
    case '180d':
      return { from: addCalendarDays(today, -179), to: today };
    case '365d':
      return { from: addCalendarDays(today, -364), to: today };
    case 'this_month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last_month': {
      const [year = 2026, month = 1] = today.split('-').map(Number);
      const lastDayPrev = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
      return { from: `${lastDayPrev.slice(0, 8)}01`, to: lastDayPrev };
    }
    case 'custom':
      return { from: query.from ?? today, to: query.to ?? today };
  }
}

export function resolveAnalyticsWindow(
  query: Pick<MerchantAnalyticsQuery, 'preset' | 'from' | 'to' | 'compare' | 'granularity'>,
  instant: Date,
  timeZone: string,
): ResolvedAnalyticsWindow {
  const today = businessDateAt(instant, timeZone);
  const { from, to } = resolveRangeFromPreset(query, today);
  const days = diffCalendarDaysInclusive(from, to);
  const period: AnalyticsDateRange = {
    from,
    to,
    nextDayAfterTo: addCalendarDays(to, 1),
    days,
  };

  const granularity: MerchantAnalyticsEffectiveGranularity =
    query.granularity !== 'auto'
      ? query.granularity
      : days <= 62
        ? 'day'
        : days <= 180
          ? 'week'
          : 'month';

  let previousPeriod: AnalyticsDateRange | null = null;
  if (query.compare === 'previous_period') {
    const prevTo = addCalendarDays(from, -1);
    const prevFrom = addCalendarDays(prevTo, -(days - 1));
    previousPeriod = {
      from: prevFrom,
      to: prevTo,
      nextDayAfterTo: from,
      days,
    };
  }

  return {
    period,
    previousPeriod,
    granularity,
    buckets: buildBuckets(period.from, period.to, granularity),
    previousBuckets: previousPeriod
      ? buildBuckets(previousPeriod.from, previousPeriod.to, granularity)
      : [],
    dailyDates: enumerateDates(period.from, period.to),
  };
}

export const roundTo = (value: number, decimals = 1): number => Number(value.toFixed(decimals));

export function computeRatePct(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return roundTo((numerator / denominator) * 100, 1);
}

export function computeDelta(
  current: number | null,
  previous: number | null,
  decimals = 1,
): { delta: number | null; deltaPct: number | null } {
  if (current === null || previous === null) {
    return { delta: null, deltaPct: null };
  }
  const delta = roundTo(current - previous, decimals);
  const deltaPct = previous === 0 ? null : roundTo(((current - previous) / previous) * 100, 1);
  return { delta, deltaPct };
}

export function medianOf(sortedAsc: readonly number[]): number {
  if (sortedAsc.length === 0) return 0;
  const mid = Math.floor(sortedAsc.length / 2);
  if (sortedAsc.length % 2 === 1) return sortedAsc[mid] ?? 0;
  return ((sortedAsc[mid - 1] ?? 0) + (sortedAsc[mid] ?? 0)) / 2;
}

export type DailyAnomalyResult = {
  date: string;
  visits: number;
  expectedMedian: number;
  zScore: number;
  direction: 'high' | 'low';
  deviationPct: number | null;
};

// Detección univariada robusta (mediana + MAD) para marcar días atípicos sin borrar datos.
export function detectDailyAnomalies(dailyPoints: readonly { date: string; visits: number }[]): {
  byDate: Map<string, DailyAnomalyResult>;
  list: DailyAnomalyResult[];
} {
  const byDate = new Map<string, DailyAnomalyResult>();
  const list: DailyAnomalyResult[] = [];
  if (dailyPoints.length < ANOMALY_MIN_DAYS) return { byDate, list };

  const sorted = dailyPoints.map((p) => p.visits).toSorted((a, b) => a - b);
  const med = medianOf(sorted);
  const absDevs = sorted.map((v) => Math.abs(v - med)).toSorted((a, b) => a - b);
  const mad = medianOf(absDevs);
  if (mad === 0) return { byDate, list };

  for (const point of dailyPoints) {
    const z = (0.6745 * (point.visits - med)) / mad;
    if (Math.abs(z) <= ANOMALY_Z_THRESHOLD) continue;
    const direction: 'high' | 'low' = z > 0 ? 'high' : 'low';
    const item: DailyAnomalyResult = {
      date: point.date,
      visits: point.visits,
      expectedMedian: roundTo(med, 1),
      zScore: roundTo(z, 2),
      direction,
      deviationPct: med === 0 ? null : roundTo(((point.visits - med) / med) * 100, 1),
    };
    byDate.set(point.date, item);
    list.push(item);
  }
  return { byDate, list };
}

export function classifyCustomerRfm(input: {
  recencyDays: number;
  totalVisits: number;
}): MerchantRfmSegment {
  if (input.recencyDays <= 30) {
    return input.totalVisits >= 4 ? 'frequent' : 'growing';
  }
  if (input.recencyDays <= 60) return 'at_risk';
  return 'dormant';
}

export function evaluateOkrs(
  currentValues: Record<MerchantOkrMetricKey, number | null>,
  savedTargets: readonly SavedOkrTarget[],
): OkrProgress[] {
  const savedByKey = new Map(savedTargets.map((target) => [target.metricKey, target]));

  return MERCHANT_OKR_METRIC_KEYS.map((metricKey) => {
    const definition = MERCHANT_METRICS_CATALOG[metricKey];
    const saved = savedByKey.get(metricKey);
    const targetValue = saved?.targetValue ?? definition.defaultTarget;
    const periodKind = saved?.periodKind ?? 'monthly';
    const currentValue = currentValues[metricKey];

    if (currentValue === null) {
      return {
        metricKey,
        objective: definition.objective,
        label: definition.label,
        currentValue: null,
        targetValue,
        periodKind,
        progressPct: null,
        status: 'no_data',
        isCustomTarget: Boolean(saved),
      };
    }

    const progressPct = roundTo(Math.min(200, (currentValue / targetValue) * 100), 1);
    const status =
      currentValue >= targetValue ? 'achieved' : progressPct >= 75 ? 'on_track' : 'at_risk';

    return {
      metricKey,
      objective: definition.objective,
      label: definition.label,
      currentValue,
      targetValue,
      periodKind,
      progressPct,
      status,
      isCustomTarget: Boolean(saved),
    };
  });
}

export function buildHeatmapGrid(
  hours: readonly OpeningHourRange[],
  counts: readonly { dayOfWeek: number; hour: number; visits: number }[],
) {
  const countMap = new Map(counts.map((item) => [`${item.dayOfWeek}:${item.hour}`, item.visits]));
  const grid: { dayOfWeek: number; hour: number; visits: number; isOpen: boolean }[] = [];

  for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
    for (let hour = 0; hour < 24; hour += 1) {
      const visits = countMap.get(`${dayOfWeek}:${hour}`) ?? 0;
      const isOpen =
        isOpenNow(hours, { dayOfWeek, minutes: hour * 60 }) ||
        isOpenNow(hours, { dayOfWeek, minutes: hour * 60 + 30 });
      grid.push({ dayOfWeek, hour, visits, isOpen });
    }
  }
  return grid;
}

const FORMULA_PREFIX = /^[\s\u00a0]*[=+\-@]|^[\t\r\n]/;

export function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return '';
  let text = String(value);
  // Neutraliza CSV Injection para planillas (Excel / LibreOffice / Google Sheets).
  if (FORMULA_PREFIX.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function buildCsvReport(input: {
  metadata: readonly [string, string][];
  headers: readonly string[];
  rows: readonly (readonly (string | number | boolean | null | undefined)[])[];
}): string {
  const lines: string[] = [];
  for (const [label, val] of input.metadata) {
    lines.push(`${sanitizeCsvCell(label)},${sanitizeCsvCell(val)}`);
  }
  if (input.metadata.length > 0) lines.push('');
  lines.push(input.headers.map((header) => sanitizeCsvCell(header)).join(','));
  for (const row of input.rows) {
    lines.push(row.map((cell) => sanitizeCsvCell(cell)).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
