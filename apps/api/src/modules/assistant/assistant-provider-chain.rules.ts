import {
  APICallError,
  InvalidArgumentError,
  InvalidPromptError,
  InvalidToolInputError,
  NoSuchToolError,
  RetryError,
  TypeValidationError,
} from 'ai';
import { AssistantLoopError } from './assistant-loop.errors.ts';

export const DEFAULT_MINUTE_PAUSE_MS = 60_000;
export const MAX_MINUTE_PAUSE_MS = 5 * 60_000;
export const MAX_DAILY_PAUSE_MS = 48 * 60 * 60 * 1_000;
export const DEFAULT_TRANSIENT_PAUSE_MS = 30_000;
const MIN_PAUSE_MS = 1_000;

export type AssistantProviderPauseReason = 'rate_limit_minute' | 'rate_limit_daily' | 'transient';

export type AssistantProviderStateRecord = {
  providerKey: string;
  pausedUntil: Date | null;
  pauseReason: AssistantProviderPauseReason | null;
  tokensUsedToday: number;
  usageDay: string;
};

export type ProviderErrorClassification =
  | {
      action: 'switch';
      pauseReason: AssistantProviderPauseReason;
      pausedUntil: Date;
    }
  | {
      action: 'fail';
      reason: 'bad_request' | 'aborted';
    };

export function utcDayString(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function nextUtcMidnight(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

const DURATION_UNITS_MS = {
  ms: 1,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
} as const;

function clampResetDelayMs(ms: number): number | undefined {
  if (!Number.isFinite(ms) || ms < 0) return undefined;
  return Math.min(MAX_DAILY_PAUSE_MS, Math.round(ms));
}

/** Interpreta `retry-after` o `x-ratelimit-reset-*` (segundos, duraciones `1m30s` o fecha HTTP). */
export function parseResetDelayMs(raw: string, now: Date): number | undefined {
  const trimmed = raw.trim();
  if (trimmed === '') return undefined;

  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return clampResetDelayMs(seconds * 1_000);
  }

  if (/^(?:\d+(?:\.\d+)?(?:ms|s|m|h|d))+$/i.test(trimmed)) {
    let totalMs = 0;
    const tokenPattern = /(\d+(?:\.\d+)?)(ms|s|m|h|d)/gi;
    for (const match of trimmed.matchAll(tokenPattern)) {
      const amount = Number(match[1]);
      const unit = match[2]?.toLowerCase() as keyof typeof DURATION_UNITS_MS | undefined;
      if (!Number.isFinite(amount) || !unit) return undefined;
      totalMs += amount * DURATION_UNITS_MS[unit];
    }
    return clampResetDelayMs(totalMs);
  }

  const parsedDateMs = Date.parse(trimmed);
  if (Number.isFinite(parsedDateMs)) {
    return clampResetDelayMs(Math.max(0, parsedDateMs - now.getTime()));
  }

  return undefined;
}

function normalizeHeaders(rawHeaders: unknown): Map<string, string> {
  const headers = new Map<string, string>();
  if (!rawHeaders || typeof rawHeaders !== 'object') return headers;

  if (rawHeaders instanceof Headers) {
    rawHeaders.forEach((value, key) => {
      headers.set(key.toLowerCase(), value);
    });
    return headers;
  }

  for (const [key, value] of Object.entries(rawHeaders)) {
    if (typeof value === 'string') {
      headers.set(key.toLowerCase(), value);
    }
  }
  return headers;
}

function unwrapProviderError(error: unknown): unknown {
  if (RetryError.isInstance(error) && error.lastError !== undefined) {
    return error.lastError;
  }
  return error;
}

function extractHttpDetails(error: unknown): {
  statusCode: number | undefined;
  headers: Map<string, string>;
  message: string;
  responseBody: string;
  errorCode: string | undefined;
} {
  if (APICallError.isInstance(error)) {
    return {
      statusCode: error.statusCode,
      headers: normalizeHeaders(error.responseHeaders),
      message: error.message,
      responseBody: error.responseBody ?? '',
      errorCode: undefined,
    };
  }

  const record =
    error && typeof error === 'object' ? (error as Record<string, unknown>) : undefined;
  const cause =
    record?.cause && typeof record.cause === 'object'
      ? (record.cause as Record<string, unknown>)
      : undefined;

  const statusCode =
    typeof record?.statusCode === 'number'
      ? record.statusCode
      : typeof record?.status === 'number'
        ? record.status
        : undefined;
  const headers = normalizeHeaders(record?.responseHeaders ?? record?.headers);
  const message =
    error instanceof Error
      ? error.message
      : typeof record?.message === 'string'
        ? record.message
        : '';
  const responseBody = typeof record?.responseBody === 'string' ? record.responseBody : '';
  const errorCode =
    typeof record?.code === 'string'
      ? record.code
      : typeof cause?.code === 'string'
        ? cause.code
        : undefined;

  return { statusCode, headers, message, responseBody, errorCode };
}

const DAILY_LIMIT_PATTERN =
  /\b(per\s+day|daily|rpd|tpd|requests?\s+per\s+day|tokens?\s+per\s+day|daily\s+(?:limit|quota))\b/i;

const TRANSIENT_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
]);

function extractResetDelayFromHeaders(headers: Map<string, string>, now: Date): number | undefined {
  let maxDelayMs: number | undefined;
  for (const headerName of [
    'retry-after',
    'x-ratelimit-reset-requests',
    'x-ratelimit-reset-tokens',
  ]) {
    const rawValue = headers.get(headerName);
    if (!rawValue) continue;
    const delayMs = parseResetDelayMs(rawValue, now);
    if (delayMs === undefined) continue;
    maxDelayMs = maxDelayMs === undefined ? delayMs : Math.max(maxDelayMs, delayMs);
  }
  return maxDelayMs;
}

function isClientValidationError(error: unknown): boolean {
  return (
    InvalidArgumentError.isInstance(error) ||
    InvalidPromptError.isInstance(error) ||
    InvalidToolInputError.isInstance(error) ||
    NoSuchToolError.isInstance(error) ||
    TypeValidationError.isInstance(error)
  );
}

/**
 * Clasifica un error al llamar a un proveedor de la cadena (D3, ADR 0015):
 * - 400 / 422 / validación de argumentos: no cambia de proveedor (`bad_request`).
 * - 429 por minuto: pausa corta y pasa al siguiente.
 * - 429 por cuota diaria (o 401/403/404 de configuración/modelo): pausa hasta reinicio / medianoche UTC y pasa al siguiente.
 * - 5xx / 408 / red / timeout: pausa corta y pasa al siguiente (`transient`).
 */
export function classifyProviderError(error: unknown, now: Date): ProviderErrorClassification {
  const unwrapped = unwrapProviderError(error);
  if (
    unwrapped instanceof AssistantLoopError ||
    (unwrapped instanceof Error && unwrapped.name === 'AbortError')
  ) {
    return { action: 'fail', reason: 'aborted' };
  }

  if (isClientValidationError(unwrapped)) {
    return { action: 'fail', reason: 'bad_request' };
  }

  const { statusCode, headers, message, responseBody, errorCode } = extractHttpDetails(unwrapped);

  if (statusCode === 400 || statusCode === 422) {
    return { action: 'fail', reason: 'bad_request' };
  }

  if (statusCode === 429) {
    const resetDelayMs = extractResetDelayFromHeaders(headers, now);
    const mentionsDailyLimit = DAILY_LIMIT_PATTERN.test(`${message}\n${responseBody}`);

    if (resetDelayMs !== undefined && resetDelayMs > MAX_MINUTE_PAUSE_MS) {
      const candidate = new Date(now.getTime() + resetDelayMs);
      return {
        action: 'switch',
        pauseReason: 'rate_limit_daily',
        pausedUntil: Number.isFinite(candidate.getTime()) ? candidate : nextUtcMidnight(now),
      };
    }

    if (mentionsDailyLimit) {
      return {
        action: 'switch',
        pauseReason: 'rate_limit_daily',
        pausedUntil: nextUtcMidnight(now),
      };
    }

    const minutePauseMs = Math.min(
      MAX_MINUTE_PAUSE_MS,
      Math.max(MIN_PAUSE_MS, resetDelayMs ?? DEFAULT_MINUTE_PAUSE_MS),
    );
    return {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(now.getTime() + minutePauseMs),
    };
  }

  if (statusCode === 401 || statusCode === 403 || statusCode === 404) {
    return {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: nextUtcMidnight(now),
    };
  }

  const isTimeoutOrNetwork =
    (unwrapped instanceof Error &&
      (unwrapped.name === 'TimeoutError' || /timeout|timed out|fetch failed/i.test(message))) ||
    (errorCode !== undefined && TRANSIENT_CODES.has(errorCode));

  if (
    (statusCode !== undefined && (statusCode >= 500 || statusCode === 408)) ||
    isTimeoutOrNetwork
  ) {
    return {
      action: 'switch',
      pauseReason: 'transient',
      pausedUntil: new Date(now.getTime() + DEFAULT_TRANSIENT_PAUSE_MS),
    };
  }

  return { action: 'fail', reason: 'bad_request' };
}

/** Indica si una entrada de la cadena está habilitada a `now` según su pausa y tope diario de tokens. */
export function isProviderAvailable(
  state: AssistantProviderStateRecord | undefined,
  dailyTokenLimit: number,
  now: Date,
): boolean {
  if (!state) return true;
  if (state.pausedUntil !== null && state.pausedUntil.getTime() > now.getTime()) {
    return false;
  }
  const usedToday = state.usageDay === utcDayString(now) ? state.tokensUsedToday : 0;
  return usedToday < dailyTokenLimit;
}
