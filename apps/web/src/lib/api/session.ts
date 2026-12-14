'use client';

// Sesión de la pestaña (ADR 0004 y 0013): el access token vive solo en memoria y se renueva con la
// cookie HttpOnly. Un refresh ya usado revoca todas las sesiones de la familia, así que nunca puede
// haber dos a la vez: ni en la pestaña ni entre pestañas.

import { sessionResponseSchema } from '@cartio/shared';

import { ApiError, apiErrorFromResponse } from './api-error';
import { transport } from './transport';

export const apiBasePath = '/api/v1';

/** Candado entre pestañas para todo lo que cambia la cookie de refresh: el refresh y el login. */
export const refreshLockName = 'cartio-refresh';

type Listener = () => void;

function addListener(listeners: Set<Listener>, listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notify(listeners: Set<Listener>): void {
  for (const listener of listeners) listener();
}

/** `fetch` ya con reintentos: tras recargar con el servidor dormido, el refresh sale primero. */
export function createSession({ fetch = transport }: { fetch?: typeof globalThis.fetch } = {}) {
  let accessToken: string | null = null;
  // Cambia con cada login o cierre de sesión: un refresh anterior no pisa lo que vino después.
  let revision = 0;
  let pendingRefresh: Promise<void> | null = null;
  const subscribers = new Set<Listener>();
  const expiredListeners = new Set<Listener>();

  function store(token: string | null): void {
    if (token === accessToken) return;
    accessToken = token;
    notify(subscribers);
  }

  function replace(token: string | null): void {
    revision += 1;
    store(token);
  }

  /** El refresh quedó viejo: vale el login posterior, y si se cerró la sesión no hay ninguna. */
  function settleSuperseded(): void {
    if (accessToken === null) throw new ApiError(401, 'unauthenticated');
  }

  async function refresh(startedAt: number): Promise<void> {
    if (revision !== startedAt) return settleSuperseded();

    // Sin `signal`: cortar un refresh que la API ya aplicó dejaría la cookie vieja en uso.
    let response: Response;
    try {
      response = await fetch(`${apiBasePath}/auth/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json, application/problem+json' },
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch (failure) {
      throw failure instanceof ApiError ? failure : new ApiError(0, 'network_error');
    }
    const error = response.ok ? null : await apiErrorFromResponse(response);
    const body: unknown = response.ok ? await response.json().catch(() => undefined) : undefined;
    // Después de este chequeo no hay más `await`: nada cambia la sesión en el medio.
    if (revision !== startedAt) return settleSuperseded();

    if (error?.status === 401) {
      store(null);
      notify(expiredListeners);
      throw new ApiError(401, 'unauthenticated', error.requestId);
    }
    if (error) throw error;

    const parsed = sessionResponseSchema.safeParse(body);
    if (!parsed.success) throw new ApiError(response.status, 'invalid_response');
    store(parsed.data.accessToken);
  }

  // Funciones sin `this`: se pueden pasar sueltas, por ejemplo a `useSyncExternalStore`.
  return {
    getAccessToken: (): string | null => accessToken,
    /** Después de un login. */
    setAccessToken: (token: string): void => replace(token),
    /** Después de un logout. No avisa a `onSessionExpired`. */
    clearSession: (): void => replace(null),
    subscribe: (listener: Listener) => addListener(subscribers, listener),
    onSessionExpired: (listener: Listener) => addListener(expiredListeners, listener),
    /**
     * Pide un access token nuevo con la cookie de refresh. Las llamadas simultáneas comparten el
     * mismo pedido, y las pestañas se turnan con Web Locks para usar siempre la cookie rotada.
     */
    refreshSession(): Promise<void> {
      if (pendingRefresh) return pendingRefresh;
      const startedAt = revision;
      const run = () => refresh(startedAt);
      // Sin Web Locks (jsdom, navegadores viejos) queda solo el turno dentro de la pestaña.
      const locks: LockManager | undefined = globalThis.navigator?.locks;
      const started: Promise<void> = locks ? locks.request(refreshLockName, run) : run();
      pendingRefresh = started.finally(() => {
        pendingRefresh = null;
      });
      return pendingRefresh;
    },
  };
}

export type Session = ReturnType<typeof createSession>;

export const session = createSession();
