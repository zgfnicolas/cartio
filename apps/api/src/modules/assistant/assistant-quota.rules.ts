import { businessDateAt } from '../../lib/business-date.ts';

export const ASSISTANT_DAILY_LIMIT = 20;
export const ASSISTANT_MINUTE_LIMIT = 3;
export const ASSISTANT_RESERVATION_TTL_MS = 2 * 60_000;
export const ASSISTANT_RETENTION_MS = 30 * 24 * 60 * 60_000;

export type AssistantQuotaQuery = {
  createdAt: Date;
  answer: string | null;
};

export type AssistantQuotaBlock = {
  reason: 'daily_limit' | 'minute_limit' | 'in_progress';
  retryAfterSeconds: number;
};

type EvaluateAssistantQuotaInput = {
  now: Date;
  timeZone: string;
  queries: readonly AssistantQuotaQuery[];
};

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const result = {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
  if (Object.values(result).some((value) => !Number.isFinite(value))) {
    throw new Error(`No se pudo calcular el reinicio de cuota para ${timeZone}`);
  }
  return result;
}

function secondsUntilBusinessDayReset(now: Date, timeZone: string): number {
  const current = zonedParts(now, timeZone);
  const nextDate = new Date(Date.UTC(current.year, current.month - 1, current.day + 1));
  const targetUtc = Date.UTC(
    nextDate.getUTCFullYear(),
    nextDate.getUTCMonth(),
    nextDate.getUTCDate(),
  );
  let candidate = targetUtc;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const local = zonedParts(new Date(candidate), timeZone);
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    const corrected = targetUtc - (localAsUtc - candidate);
    if (corrected === candidate) break;
    candidate = corrected;
  }

  return Math.max(1, Math.ceil((candidate - now.getTime()) / 1000));
}

const retryAfter = (availableAt: number, now: Date) =>
  Math.max(1, Math.ceil((availableAt - now.getTime()) / 1000));

export function evaluateAssistantQuota({
  now,
  timeZone,
  queries,
}: EvaluateAssistantQuotaInput): AssistantQuotaBlock | null {
  const nowMs = now.getTime();
  const activeReservation = queries.find(
    ({ createdAt, answer }) =>
      answer === null &&
      createdAt.getTime() > nowMs - ASSISTANT_RESERVATION_TTL_MS &&
      createdAt.getTime() <= nowMs,
  );
  if (activeReservation) {
    return {
      reason: 'in_progress',
      retryAfterSeconds: retryAfter(
        activeReservation.createdAt.getTime() + ASSISTANT_RESERVATION_TTL_MS,
        now,
      ),
    };
  }

  const completed = queries.filter(
    ({ answer, createdAt }) => answer !== null && createdAt.getTime() <= nowMs,
  );
  const today = businessDateAt(now, timeZone);
  const completedToday = completed.filter(
    ({ createdAt }) => businessDateAt(createdAt, timeZone) === today,
  );
  if (completedToday.length >= ASSISTANT_DAILY_LIMIT) {
    return {
      reason: 'daily_limit',
      retryAfterSeconds: secondsUntilBusinessDayReset(now, timeZone),
    };
  }

  const minuteCutoff = nowMs - 60_000;
  const completedThisMinute = completed.filter(
    ({ createdAt }) => createdAt.getTime() > minuteCutoff,
  );
  if (completedThisMinute.length >= ASSISTANT_MINUTE_LIMIT) {
    const oldest = Math.min(...completedThisMinute.map(({ createdAt }) => createdAt.getTime()));
    return {
      reason: 'minute_limit',
      retryAfterSeconds: retryAfter(oldest + 60_000, now),
    };
  }

  return null;
}
