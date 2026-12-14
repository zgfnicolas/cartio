'use client';

// Un `fetch` que reintenta los fallos transitorios (retry.ts) y avisa a `wakeNotice` mientras
// dura el pedido. Lo usan el cliente y el refresh de la sesión: después de recargar con el
// servidor dormido, lo primero que sale es el refresh.
//
// Rechaza con `ApiError` (`network_error`, `server_waking`) o, si se cancela, con el motivo de la
// cancelación. Devuelve cualquier otra respuesta, buena o mala, para que quien llama la interprete.

import { ApiError } from './api-error';
import {
  abortableSleep,
  isTransientStatus,
  nextDelayMs,
  parseRetryAfter,
  shouldRetry,
  type TransientFailure,
} from './retry';
import { wakeNotice as defaultWakeNotice, type WakeNotice } from './wake-notice';

export type TransportDeps = {
  fetch?: typeof globalThis.fetch;
  sleep?: (ms: number, signal?: AbortSignal | null) => Promise<void>;
  random?: () => number;
  now?: () => number;
  wakeNotice?: Pick<WakeNotice, 'start'>;
};

export type Transport = typeof globalThis.fetch & {
  singleAttempt: typeof globalThis.fetch;
};

const isProblem = (response: Response): boolean =>
  response.headers.get('Content-Type')?.includes('application/problem+json') ?? false;

export function createTransport({
  fetch = (input, init) => globalThis.fetch(input, init),
  sleep = abortableSleep,
  random = Math.random,
  now = Date.now,
  wakeNotice = defaultWakeNotice,
}: TransportDeps = {}): Transport {
  async function send(
    input: RequestInfo | URL,
    init?: RequestInit,
    retry = true,
  ): Promise<Response> {
    const method = init?.method ?? 'GET';
    const signal = init?.signal;
    const finish = wakeNotice.start();
    try {
      const startedAt = now();
      for (let attempt = 1; ; attempt += 1) {
        let response: Response | null = null;
        try {
          response = await fetch(input, init);
        } catch {
          // Una cancelación no es un fallo de red: sale tal cual.
          signal?.throwIfAborted();
        }

        if (!retry) {
          if (response === null) throw new ApiError(0, 'network_error');
          return response;
        }

        if (response !== null && !isTransientStatus(response.status)) return response;

        const failure: TransientFailure =
          response === null
            ? { kind: 'network' }
            : { kind: 'response', status: response.status, problem: isProblem(response) };
        const retryable = shouldRetry(method, failure);
        const delay = retryable
          ? nextDelayMs({
              attempt,
              elapsedMs: now() - startedAt,
              retryAfterSeconds: parseRetryAfter(response?.headers.get('Retry-After') ?? null),
              random,
            })
          : null;

        if (delay === null) {
          if (response === null) throw new ApiError(0, 'network_error');
          // Un 502/503/504 sin problem+json, después de insistir, es el servidor que no despertó.
          if (retryable && !isProblem(response))
            throw new ApiError(response.status, 'server_waking');
          return response;
        }

        // Sin leer el cuerpo de la respuesta que se descarta, la conexión queda ocupada.
        await response?.body?.cancel().catch(() => undefined);
        await sleep(delay, signal);
      }
    } finally {
      finish();
    }
  }

  const transport = ((input, init) => send(input, init)) as Transport;
  transport.singleAttempt = (input, init) => send(input, init, false);
  return transport;
}

export const transport = createTransport();
