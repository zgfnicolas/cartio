'use client';

// Política de reintento ante el arranque en frío de Render (RNF-10): funciones puras, sin red ni
// reloj, para que se prueben con tablas. El que las usa es `transport.ts`.

// Render gratuito tarda más de 60 s en despertar (medido el 2026-12-19, #300): el presupuesto tiene
// que cubrir ese arranque en frío, o la primera visita después de un rato sin uso termina en error.

/**
 * Intentos en total, el primero incluido. Es solo un techo: tiene que ser lo bastante alto para que
 * mande `maxTotalMs` (con el jitter mínimo caben 12 intentos en 90 s), no la cantidad de intentos.
 */
export const maxAttempts = 12;
/** Tiempo total desde el primer intento: pasado esto no se espera más. */
export const maxTotalMs = 90_000;
const baseDelayMs = 1_000;
/** Tope de la espera entre intentos, para seguir preguntando mientras el servidor arranca. */
const maxDelayMs = 15_000;

/** Lo que falla de forma transitoria: o no hubo respuesta, o la dio el proxy o la API. */
export type TransientFailure =
  { kind: 'network' } | { kind: 'response'; status: number; problem: boolean };

const transientStatuses = new Set([502, 503, 504]);

export const isTransientStatus = (status: number): boolean => transientStatuses.has(status);

/** El pedido no cambia nada en la API, así que repetirlo es seguro. */
const isSafeMethod = (method: string): boolean => method === 'GET' || method === 'HEAD';

/**
 * ¿Se reintenta? `GET` y `HEAD`, siempre. Los demás solo si el pedido seguro no llegó a la API: un
 * 502 o 503 sin problem+json, que devuelve el proxy o Render. Un 504, un 503 de la propia API o un
 * corte de red pudieron haberse aplicado.
 */
export function shouldRetry(method: string, failure: TransientFailure): boolean {
  if (isSafeMethod(method.toUpperCase())) return true;
  if (failure.kind === 'network') return false;
  return (failure.status === 502 || failure.status === 503) && !failure.problem;
}

/** `Retry-After` en segundos. La fecha HTTP no se interpreta: se usa el backoff. */
export function parseRetryAfter(header: string | null): number | undefined {
  if (header === null || !/^\d{1,6}$/.test(header.trim())) return undefined;
  return Number(header.trim());
}

/**
 * 1 s, 2 s, 4 s, 8 s y después 15 s, con ±25 % de jitter. Mientras duplica, cada espera es mayor
 * que la anterior aunque toque el extremo; el tope de 15 s se aplica antes del jitter.
 */
export function backoffMs(attempt: number, random: () => number): number {
  const base = Math.min(baseDelayMs * 2 ** (attempt - 1), maxDelayMs);
  return base * (0.75 + random() * 0.5);
}

/**
 * Cuánto esperar antes del próximo intento, o `null` si no corresponde otro. `attempt` es el
 * intento que acaba de fallar (el primero es 1). `Retry-After` manda sobre el backoff.
 */
export function nextDelayMs({
  attempt,
  elapsedMs,
  retryAfterSeconds,
  random,
}: {
  attempt: number;
  elapsedMs: number;
  retryAfterSeconds: number | undefined;
  random: () => number;
}): number | null {
  if (attempt >= maxAttempts) return null;
  const delay =
    retryAfterSeconds === undefined ? backoffMs(attempt, random) : retryAfterSeconds * 1_000;
  return elapsedMs + delay > maxTotalMs ? null : delay;
}

/** Espera `ms`; si `signal` se cancela antes, termina enseguida y rechaza con su motivo. */
export async function abortableSleep(ms: number, signal?: AbortSignal | null): Promise<void> {
  signal?.throwIfAborted();
  await new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal?.addEventListener('abort', finish, { once: true });
  });
  signal?.throwIfAborted();
}
