import assert from 'node:assert/strict';
import { APICallError, InvalidArgumentError, NoSuchToolError, RetryError } from 'ai';
import { describe, it } from 'vitest';
import { AssistantLoopError } from './assistant-loop.errors.ts';
import {
  classifyProviderError,
  DEFAULT_MINUTE_PAUSE_MS,
  DEFAULT_TRANSIENT_PAUSE_MS,
  isProviderAvailable,
  MAX_DAILY_PAUSE_MS,
  nextUtcMidnight,
  parseResetDelayMs,
  utcDayString,
} from './assistant-provider-chain.rules.ts';

const NOW = new Date('2026-12-21T15:30:00.000Z');

function apiCallError(
  statusCode: number,
  options: { message?: string; headers?: Record<string, string>; body?: string } = {},
) {
  return new APICallError({
    message: options.message ?? `HTTP ${statusCode}`,
    url: 'https://api.example.test/v1/chat/completions',
    requestBodyValues: {},
    statusCode,
    ...(options.headers ? { responseHeaders: options.headers } : {}),
    ...(options.body ? { responseBody: options.body } : {}),
  });
}

describe('reglas puras de la cadena de proveedores (RN-44, RN-31)', () => {
  it('interpreta cabeceras retry-after y x-ratelimit-reset-* en segundos, compuestos y fecha HTTP', () => {
    assert.equal(parseResetDelayMs('42', NOW), 42_000);
    assert.equal(parseResetDelayMs('1m30s', NOW), 90_000);
    assert.equal(parseResetDelayMs('2h15m500ms', NOW), 8_100_500);
    assert.equal(parseResetDelayMs('Mon, 21 Dec 2026 15:32:00 GMT', NOW), 120_000);
    assert.equal(parseResetDelayMs('999999999', NOW), MAX_DAILY_PAUSE_MS);
    assert.equal(parseResetDelayMs('invalido', NOW), undefined);
    assert.equal(
      nextUtcMidnight(new Date('2026-12-31T23:50:00.000Z')).toISOString(),
      '2027-01-01T00:00:00.000Z',
    );
  });

  it('rn44 ante 429 por minuto pausa según cabecera o 60 s por defecto y cambia de proveedor', () => {
    const withRetryAfter = classifyProviderError(
      apiCallError(429, { headers: { 'Retry-After': '25' } }),
      NOW,
    );
    assert.deepEqual(withRetryAfter, {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(NOW.getTime() + 25_000),
    });

    const minFloor = classifyProviderError(
      apiCallError(429, { headers: { 'Retry-After': '0' } }),
      NOW,
    );
    assert.deepEqual(minFloor, {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(NOW.getTime() + 1_000),
    });

    const withGroqReset = classifyProviderError(
      apiCallError(429, {
        headers: new Headers({ 'x-ratelimit-reset-requests': '1m20s' }) as unknown as Record<
          string,
          string
        >,
      }),
      NOW,
    );
    assert.deepEqual(withGroqReset, {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(NOW.getTime() + 80_000),
    });

    const withoutHeaders = classifyProviderError(apiCallError(429), NOW);
    assert.deepEqual(withoutHeaders, {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(NOW.getTime() + DEFAULT_MINUTE_PAUSE_MS),
    });

    const atMinuteBorder = classifyProviderError(
      apiCallError(429, { headers: { 'retry-after': '300' } }),
      NOW,
    );
    assert.deepEqual(atMinuteBorder, {
      action: 'switch',
      pauseReason: 'rate_limit_minute',
      pausedUntil: new Date(NOW.getTime() + 300_000),
    });

    const overMinuteBorder = classifyProviderError(
      apiCallError(429, { headers: { 'retry-after': '301' } }),
      NOW,
    );
    assert.deepEqual(overMinuteBorder, {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: new Date(NOW.getTime() + 301_000),
    });
  });

  it('rn44 ante 429 por cuota diaria o 401/403/404 pausa hasta el reset acotado o la medianoche UTC', () => {
    const byHeader = classifyProviderError(
      apiCallError(429, { headers: { 'x-ratelimit-reset-tokens': '6h', 'retry-after': '10' } }),
      NOW,
    );
    assert.deepEqual(byHeader, {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: new Date(NOW.getTime() + 6 * 3_600_000),
    });

    const cappedDaily = classifyProviderError(
      apiCallError(429, { headers: { 'retry-after': '999999999' } }),
      NOW,
    );
    assert.deepEqual(cappedDaily, {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: new Date(NOW.getTime() + MAX_DAILY_PAUSE_MS),
    });

    const byMessage = classifyProviderError(
      apiCallError(429, {
        message: 'Rate limit reached for requests per day (RPD)',
      }),
      NOW,
    );
    assert.deepEqual(byMessage, {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: new Date('2026-12-22T00:00:00.000Z'),
    });

    const byBodyWithShortRetryAfter = classifyProviderError(
      apiCallError(429, {
        headers: { 'retry-after': '60' },
        body: JSON.stringify({ error: { message: 'TPD limit exceeded' } }),
      }),
      NOW,
    );
    assert.deepEqual(byBodyWithShortRetryAfter, {
      action: 'switch',
      pauseReason: 'rate_limit_daily',
      pausedUntil: new Date('2026-12-22T00:00:00.000Z'),
    });

    for (const authOrModelStatus of [401, 403, 404]) {
      assert.deepEqual(classifyProviderError(apiCallError(authOrModelStatus), NOW), {
        action: 'switch',
        pauseReason: 'rate_limit_daily',
        pausedUntil: new Date('2026-12-22T00:00:00.000Z'),
      });
    }
  });

  it('rn44 ante 5xx, 408 o errores de red/timeout envueltos en RetryError aplica pausa corta transient', () => {
    for (const statusCode of [408, 500, 502, 503]) {
      assert.deepEqual(classifyProviderError(apiCallError(statusCode), NOW), {
        action: 'switch',
        pauseReason: 'transient',
        pausedUntil: new Date(NOW.getTime() + DEFAULT_TRANSIENT_PAUSE_MS),
      });
    }

    const timeout = new Error('The operation timed out');
    timeout.name = 'TimeoutError';
    assert.deepEqual(classifyProviderError(timeout, NOW), {
      action: 'switch',
      pauseReason: 'transient',
      pausedUntil: new Date(NOW.getTime() + DEFAULT_TRANSIENT_PAUSE_MS),
    });

    const retryWrapped = new RetryError({
      message: 'retry failed',
      reason: 'maxRetriesExceeded',
      errors: [apiCallError(503)],
    });
    assert.deepEqual(classifyProviderError(retryWrapped, NOW), {
      action: 'switch',
      pauseReason: 'transient',
      pausedUntil: new Date(NOW.getTime() + DEFAULT_TRANSIENT_PAUSE_MS),
    });

    const socketReset = {
      status: undefined,
      cause: { code: 'ECONNRESET' },
      message: 'socket hang up',
    };
    assert.deepEqual(classifyProviderError(socketReset, NOW), {
      action: 'switch',
      pauseReason: 'transient',
      pausedUntil: new Date(NOW.getTime() + DEFAULT_TRANSIENT_PAUSE_MS),
    });
  });

  it('rn44 un 400, 422, validación o error desconocido no cambia de proveedor, y AssistantLoopError cancela', () => {
    assert.deepEqual(classifyProviderError(apiCallError(400), NOW), {
      action: 'fail',
      reason: 'bad_request',
    });
    assert.deepEqual(classifyProviderError(apiCallError(422), NOW), {
      action: 'fail',
      reason: 'bad_request',
    });
    assert.deepEqual(
      classifyProviderError(
        new InvalidArgumentError({ parameter: 'messages', value: [], message: 'invalid' }),
        NOW,
      ),
      { action: 'fail', reason: 'bad_request' },
    );
    assert.deepEqual(classifyProviderError(new NoSuchToolError({ toolName: 'unknown' }), NOW), {
      action: 'fail',
      reason: 'bad_request',
    });
    assert.deepEqual(classifyProviderError(new Error('unexpected failure'), NOW), {
      action: 'fail',
      reason: 'bad_request',
    });

    const aborted = new Error('cancelled');
    aborted.name = 'AbortError';
    assert.deepEqual(classifyProviderError(aborted, NOW), {
      action: 'fail',
      reason: 'aborted',
    });

    const deadlineError = new AssistantLoopError('deadline_exceeded');
    assert.deepEqual(classifyProviderError(deadlineError, NOW), {
      action: 'fail',
      reason: 'aborted',
    });
  });

  it('rn31 y rn44 evalúa disponibilidad por pausa vigente/vencida y tope diario de tokens', () => {
    const today = utcDayString(NOW);
    assert.equal(isProviderAvailable(undefined, 100_000, NOW), true);

    assert.equal(
      isProviderAvailable(
        {
          providerKey: 'groq:openai/gpt-oss-120b',
          pausedUntil: new Date(NOW.getTime() + 1_000),
          pauseReason: 'rate_limit_minute',
          tokensUsedToday: 0,
          usageDay: today,
        },
        100_000,
        NOW,
      ),
      false,
    );

    // Pausa ya vencida en `now` pero con tope diario agotado: sigue bloqueado hasta medianoche UTC.
    assert.equal(
      isProviderAvailable(
        {
          providerKey: 'groq:openai/gpt-oss-120b',
          pausedUntil: NOW,
          pauseReason: 'rate_limit_minute',
          tokensUsedToday: 100_000,
          usageDay: today,
        },
        100_000,
        NOW,
      ),
      false,
    );

    // Pausa ya vencida en `now` y con cupo disponible: vuelve a estar disponible.
    assert.equal(
      isProviderAvailable(
        {
          providerKey: 'groq:openai/gpt-oss-120b',
          pausedUntil: NOW,
          pauseReason: 'rate_limit_minute',
          tokensUsedToday: 50_000,
          usageDay: today,
        },
        100_000,
        NOW,
      ),
      true,
    );

    // Tope de tokens alcanzado hoy: bloquea; si el registro quedó de ayer, se reinicia.
    assert.equal(
      isProviderAvailable(
        {
          providerKey: 'groq:openai/gpt-oss-120b',
          pausedUntil: null,
          pauseReason: null,
          tokensUsedToday: 100_000,
          usageDay: today,
        },
        100_000,
        NOW,
      ),
      false,
    );

    assert.equal(
      isProviderAvailable(
        {
          providerKey: 'groq:openai/gpt-oss-120b',
          pausedUntil: null,
          pauseReason: null,
          tokensUsedToday: 100_000,
          usageDay: '2026-12-20',
        },
        100_000,
        NOW,
      ),
      true,
    );
  });
});
