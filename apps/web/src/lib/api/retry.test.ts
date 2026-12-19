import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  abortableSleep,
  backoffMs,
  maxAttempts,
  maxTotalMs,
  nextDelayMs,
  parseRetryAfter,
  shouldRetry,
  type TransientFailure,
} from './retry';

const network: TransientFailure = { kind: 'network' };
const response = (status: number, problem: boolean): TransientFailure => ({
  kind: 'response',
  status,
  problem,
});

describe('shouldRetry', () => {
  it.each([
    // método, fallo, ¿se reintenta?
    ['GET', network, true],
    ['HEAD', network, true],
    ['GET', response(502, false), true],
    ['GET', response(503, true), true],
    ['GET', response(504, true), true],
    ['get', response(504, false), true],
    ['POST', network, false],
    ['PATCH', network, false],
    ['POST', response(502, false), true],
    ['PUT', response(503, false), true],
    ['PATCH', response(502, false), true],
    ['DELETE', response(503, false), true],
    ['POST', response(502, true), false],
    ['POST', response(503, true), false],
    ['POST', response(504, false), false],
    ['DELETE', response(504, true), false],
  ] as const)('%s con %j → %s', (method, failure, expected) => {
    expect(shouldRetry(method, failure)).toBe(expected);
  });
});

describe('parseRetryAfter', () => {
  it.each([
    ['2', 2],
    [' 30 ', 30],
    ['0', 0],
    [null, undefined],
    ['', undefined],
    ['-1', undefined],
    ['1.5', undefined],
    ['Wed, 21 Oct 2026 07:28:00 GMT', undefined],
    ['9999999', undefined],
  ])('%j → %s', (header, expected) => {
    expect(parseRetryAfter(header)).toBe(expected);
  });
});

describe('backoffMs', () => {
  it('duplica la espera hasta el tope: 1 s, 2 s, 4 s, 8 s y después 15 s sin jitter', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map((attempt) => backoffMs(attempt, () => 0.5))).toEqual([
      1000, 2000, 4000, 8000, 15_000, 15_000, 15_000,
    ]);
  });

  it('el jitter se queda en ±25 % y no alcanza para igualar la espera siguiente', () => {
    for (const attempt of [1, 2, 3]) {
      const lowest = backoffMs(attempt, () => 0);
      const highest = backoffMs(attempt, () => 1);
      const base = 1000 * 2 ** (attempt - 1);
      expect(lowest).toBe(base * 0.75);
      expect(highest).toBe(base * 1.25);
      expect(highest).toBeLessThan(backoffMs(attempt + 1, () => 0));
    }
  });

  it('el tope de 15 s se aplica antes del jitter', () => {
    expect(backoffMs(5, () => 0)).toBe(11_250);
    expect(backoffMs(5, () => 1)).toBe(18_750);
    expect(backoffMs(7, () => 0)).toBe(11_250);
    // El máximo de la espera 4 (8 s + 25 %) sigue por debajo del mínimo de la 5.
    expect(backoffMs(4, () => 1)).toBeLessThan(backoffMs(5, () => 0));
  });

  it('rnf10 el presupuesto cubre un arranque en frío de más de 60 s aunque los pedidos fallen al instante', () => {
    // Peor caso: jitter mínimo y cada pedido falla sin demora; solo cuentan las esperas.
    let elapsedMs = 0;
    let attempts = 1;
    // El tope de iteraciones evita que un bug en el corte cuelgue el test en vez de hacerlo fallar.
    for (let guard = 0; guard <= maxAttempts; guard += 1) {
      const delay = nextDelayMs({
        attempt: attempts,
        elapsedMs,
        retryAfterSeconds: undefined,
        random: () => 0,
      });
      if (delay === null) break;
      elapsedMs += delay;
      attempts += 1;
    }

    expect(attempts).toBeLessThanOrEqual(maxAttempts);
    expect(elapsedMs).toBeGreaterThan(61_000);
    expect(elapsedMs).toBeLessThanOrEqual(maxTotalMs);
  });
});

describe('nextDelayMs', () => {
  const next = (overrides: Partial<Parameters<typeof nextDelayMs>[0]> = {}) =>
    nextDelayMs({
      attempt: 1,
      elapsedMs: 0,
      retryAfterSeconds: undefined,
      random: () => 0.5,
      ...overrides,
    });

  it('usa el backoff del intento que falló', () => {
    expect(next({ attempt: 3 })).toBe(4000);
  });

  it('Retry-After en segundos manda sobre el backoff', () => {
    expect(next({ attempt: 3, retryAfterSeconds: 2 })).toBe(2000);
    expect(next({ attempt: 1, retryAfterSeconds: 10 })).toBe(10_000);
  });

  it(`corta en el intento ${maxAttempts}`, () => {
    expect(next({ attempt: maxAttempts - 1 })).not.toBeNull();
    expect(next({ attempt: maxAttempts })).toBeNull();
  });

  it(`no espera si se pasaría de ${maxTotalMs / 1000} s en total`, () => {
    expect(next({ attempt: 2, elapsedMs: maxTotalMs - 2000 })).toBe(2000);
    expect(next({ attempt: 2, elapsedMs: maxTotalMs - 1999 })).toBeNull();
  });

  it('un Retry-After más largo que lo que queda de presupuesto no se espera', () => {
    expect(next({ retryAfterSeconds: maxTotalMs / 1000 })).toBe(maxTotalMs);
    expect(next({ retryAfterSeconds: maxTotalMs / 1000 + 1 })).toBeNull();
  });
});

describe('abortableSleep', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('resuelve cuando pasa el tiempo', async () => {
    vi.useFakeTimers();
    const done = vi.fn();

    const sleeping = abortableSleep(1000).then(done);
    await vi.advanceTimersByTimeAsync(999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await sleeping;

    expect(done).toHaveBeenCalled();
  });

  it('rechaza con el motivo de la cancelación y libera el timer', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();

    const sleeping = abortableSleep(1000, controller.signal);
    controller.abort();

    await expect(sleeping).rejects.toMatchObject({ name: 'AbortError' });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('con una señal ya cancelada no espera', async () => {
    vi.useFakeTimers();

    await expect(abortableSleep(1000, AbortSignal.abort())).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(vi.getTimerCount()).toBe(0);
  });
});
