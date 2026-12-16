import { businessDateAt } from '../../lib/business-date.ts';

export const ASSISTANT_DAILY_LIMIT = 20;
// Tope técnico (#278): cuenta todo lo que se completó en el día, repreguntas incluidas.
export const ASSISTANT_DAILY_REQUEST_LIMIT = 40;
export const ASSISTANT_MAX_CONSECUTIVE_CLARIFICATIONS = 2;
// Cerca del tope diario gratuito de Groq para gpt-oss-120b (~200.000 tokens): deja margen.
export const ASSISTANT_DAILY_TOKEN_LIMIT = 150_000;
// Tope por cliente (#278): un solo cliente no puede gastar el tope del servidor.
export const ASSISTANT_CUSTOMER_DAILY_TOKEN_LIMIT = 25_000;
export const ASSISTANT_MINUTE_LIMIT = 3;
export const ASSISTANT_RESERVATION_TTL_MS = 2 * 60_000;
export const ASSISTANT_RETENTION_MS = 30 * 24 * 60 * 60_000;

export type AssistantQueryKind = 'reply' | 'abstention' | 'clarification';

export type AssistantQuotaQuery = {
  createdAt: Date;
  answer: string | null;
  kind: AssistantQueryKind;
  /** Tokens que gastó la consulta (prompt + respuesta). */
  tokens?: number;
};

export type AssistantQuotaBlock = {
  reason:
    | 'daily_limit'
    | 'request_limit'
    | 'minute_limit'
    | 'in_progress'
    | 'server_busy'
    | 'customer_token_limit';
  retryAfterSeconds: number;
};

type EvaluateAssistantQuotaInput = {
  now: Date;
  timeZone: string;
  queries: readonly AssistantQuotaQuery[];
  /** Tokens de todo el servidor desde el inicio del día de negocio (tope blando, #278). */
  serverTokensToday?: number;
  serverTokenLimit?: number;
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

// Instante (en ms) en que empieza el día de negocio, `dayOffset` días después del actual.
function businessDayBoundary(now: Date, timeZone: string, dayOffset: number): number {
  const current = zonedParts(now, timeZone);
  const nextDate = new Date(Date.UTC(current.year, current.month - 1, current.day + dayOffset));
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

  return candidate;
}

function secondsUntilBusinessDayReset(now: Date, timeZone: string): number {
  return Math.max(1, Math.ceil((businessDayBoundary(now, timeZone, 1) - now.getTime()) / 1000));
}

/** Instante en que empezó el día de negocio de `now` (RN-40). */
export function businessDayStart(now: Date, timeZone: string): Date {
  return new Date(businessDayBoundary(now, timeZone, 0));
}

const retryAfter = (availableAt: number, now: Date) =>
  Math.max(1, Math.ceil((availableAt - now.getTime()) / 1000));

const isAnswer = ({ kind }: Pick<AssistantQuotaQuery, 'kind'>) => kind !== 'clarification';

function completedToday(
  queries: readonly AssistantQuotaQuery[],
  now: Date,
  timeZone: string,
): AssistantQuotaQuery[] {
  const today = businessDateAt(now, timeZone);
  return queries.filter(
    ({ answer, createdAt }) =>
      answer !== null &&
      createdAt.getTime() <= now.getTime() &&
      businessDateAt(createdAt, timeZone) === today,
  );
}

/** Consultas con respuesta que le quedan hoy: una repregunta no descuenta (RN-31). */
export function remainingToday(
  queries: readonly AssistantQuotaQuery[],
  now: Date,
  timeZone: string,
): number {
  const answered = completedToday(queries, now, timeZone).filter(isAnswer).length;
  return Math.max(0, ASSISTANT_DAILY_LIMIT - answered);
}

/** Después de dos repreguntas seguidas, la tercera vuelta tiene que recomendar o abstenerse. */
export function allowClarification(
  queries: readonly AssistantQuotaQuery[],
  now: Date,
  timeZone: string,
): boolean {
  const latest = completedToday(queries, now, timeZone)
    .toSorted((first, second) => second.createdAt.getTime() - first.createdAt.getTime())
    .slice(0, ASSISTANT_MAX_CONSECUTIVE_CLARIFICATIONS);
  return !(
    latest.length === ASSISTANT_MAX_CONSECUTIVE_CLARIFICATIONS &&
    latest.every(({ kind }) => kind === 'clarification')
  );
}

export function evaluateAssistantQuota({
  now,
  timeZone,
  queries,
  serverTokensToday = 0,
  serverTokenLimit = ASSISTANT_DAILY_TOKEN_LIMIT,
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
  const today = completedToday(queries, now, timeZone);
  // RN-31: las 20 son consultas con respuesta; una repregunta no descuenta.
  if (today.filter(isAnswer).length >= ASSISTANT_DAILY_LIMIT) {
    return {
      reason: 'daily_limit',
      retryAfterSeconds: secondsUntilBusinessDayReset(now, timeZone),
    };
  }
  // RN-31: tope de tokens del cliente, para que uno solo no agote el del servidor.
  const customerTokens = today.reduce((sum, { tokens = 0 }) => sum + tokens, 0);
  if (customerTokens >= ASSISTANT_CUSTOMER_DAILY_TOKEN_LIMIT) {
    return {
      reason: 'customer_token_limit',
      retryAfterSeconds: secondsUntilBusinessDayReset(now, timeZone),
    };
  }
  // RN-31: tope técnico que cuenta todo, repreguntas incluidas.
  if (today.length >= ASSISTANT_DAILY_REQUEST_LIMIT) {
    return {
      reason: 'request_limit',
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

  // RN-31: tope diario de tokens del servidor, cerca del límite de Groq. Es blando: dos clientes en
  // paralelo pueden pasarlo por una consulta, porque el lock es por cliente.
  if (serverTokensToday >= serverTokenLimit) {
    return {
      reason: 'server_busy',
      retryAfterSeconds: secondsUntilBusinessDayReset(now, timeZone),
    };
  }

  return null;
}
