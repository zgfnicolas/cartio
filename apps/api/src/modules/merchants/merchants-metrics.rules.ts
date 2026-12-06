// Reglas puras de métricas del dueño (HU-19, RN-14, RN-40): sin I/O ni reloj propio.

const DAY_MS = 24 * 60 * 60 * 1000;
export const METRICS_WINDOW_DAYS = 30;
const MIN_REVIEWS_FOR_SCORE = 3;

export type BusinessDateWindow = {
  days: typeof METRICS_WINDOW_DAYS;
  from: string;
  to: string;
  nextDayAfterTo: string;
  dates: readonly string[];
};

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

// Día calendario (YYYY-MM-DD) en la zona horaria de negocio (RN-40).
export function businessDateAt(instant: Date, timeZone: string): string {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  if (!year || !month || !day) throw new Error(`fecha inesperada de Intl para ${timeZone}`);
  return `${year}-${month}-${day}`;
}

function addCalendarDays(date: string, offsetDays: number): string {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day) + offsetDays * DAY_MS).toISOString().slice(0, 10);
}

// Últimos 30 días calendario inclusive en la zona horaria de negocio: [to - 29 días, to].
export function buildMetricsWindow(instant: Date, timeZone: string): BusinessDateWindow {
  const to = businessDateAt(instant, timeZone);
  const from = addCalendarDays(to, -(METRICS_WINDOW_DAYS - 1));
  const nextDayAfterTo = addCalendarDays(to, 1);
  const dates = Array.from({ length: METRICS_WINDOW_DAYS }, (_, index) =>
    addCalendarDays(from, index),
  );
  return { days: METRICS_WINDOW_DAYS, from, to, nextDayAfterTo, dates };
}

export function fillDailyVisits(
  dates: readonly string[],
  counts: readonly { date: string; count: number }[],
) {
  const byDate = new Map(counts.map(({ date, count }) => [date, count]));
  let total = 0;
  const byDay = dates.map((date) => {
    const count = byDate.get(date) ?? 0;
    total += count;
    return { date, count };
  });
  return { total, byDay };
}

const roundScore = (sum: number, count: number) => Number((sum / count).toFixed(1));

export function summarizeReviewMetrics(input: {
  periodScoreSum: number;
  periodReviewCount: number;
  cumulativeScoreSum: number;
  cumulativeReviewCount: number;
}) {
  // HU-19: promedio simple del período desde 1 reseña publicada; null si no hubo reseñas.
  const periodAverageScore =
    input.periodReviewCount === 0
      ? null
      : roundScore(input.periodScoreSum, input.periodReviewCount);

  // RN-14: la Puntuación acumulada se muestra desde 3 reseñas; antes figura como "Nuevo".
  const isNew = input.cumulativeReviewCount < MIN_REVIEWS_FOR_SCORE;
  const cumulativeAverageScore = isNew
    ? null
    : roundScore(input.cumulativeScoreSum, input.cumulativeReviewCount);

  return {
    periodAverageScore,
    periodReviewCount: input.periodReviewCount,
    cumulativeAverageScore,
    cumulativeReviewCount: input.cumulativeReviewCount,
    isNew,
  };
}
