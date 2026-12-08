import { sessionResponseSchema } from '@cartio/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, render } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { StrictMode, type ReactNode } from 'react';
import { vi } from 'vitest';

import { createQueryClient } from '../app/providers';
import { createApiClient } from '../src/lib/api/client';
import { createSession } from '../src/lib/api/session';
import type { SessionChannel, SessionMessage } from '../src/lib/auth/session-channel';
import { createSessionHint } from '../src/lib/auth/session-hint';
import { SessionProvider } from '../src/lib/auth/session-provider';
import { server } from './msw-server';

export const apiUrl = (path: string) => new URL(`/api/v1${path}`, location.origin).href;

export const sessionResponse = (accessToken: string) =>
  HttpResponse.json(sessionResponseSchema.parse({ accessToken }));

const base64Url = (value: string) =>
  btoa(value).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/**
 * Access token con la forma de un JWT y el `sub` dado, para los tests que distinguen Usuarios. La
 * firma es falsa: la web nunca la verifica (lo hace la API).
 */
export function fakeAccessToken(sub: string, nonce = '1'): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ sub, jti: nonce }));
  return `${header}.${payload}.firma`;
}

/** Deja terminar el arranque del provider (sus promesas), dentro de `act`. */
export async function flushSession(): Promise<void> {
  await act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

/** Handler que no responde hasta que el test lo libera. */
export function heldPost(path: string, respond: () => Response) {
  const gate = Promise.withResolvers<void>();
  const handler = vi.fn(async () => {
    await gate.promise;
    return respond();
  });
  server.use(http.post(apiUrl(path), handler));
  return { handler, release: () => gate.resolve() };
}

/** Canal entre pestañas en memoria: guarda lo que se publica y deja simular a la otra pestaña. */
export function createFakeChannel() {
  const posted: SessionMessage[] = [];
  const listeners = new Set<(message: SessionMessage) => void>();
  const channel: SessionChannel = {
    post: (message) => posted.push(message),
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close: () => undefined,
  };
  /** Un mensaje que manda otra pestaña. */
  const receive = (message: SessionMessage) => {
    for (const listener of listeners) listener(message);
  };
  return { channel, posted, receive };
}

/**
 * Lo que tiene una pestaña recién cargada: sesión sin token, cliente propio y caché vacía. La marca
 * usa el `localStorage` de jsdom; cada test la deja como la necesita.
 */
export function createTab() {
  const session = createSession();
  const client = createApiClient({ session });
  const queryClient = createQueryClient();
  const hint = createSessionHint();
  const fakeChannel = createFakeChannel();
  return { session, client, queryClient, hint, ...fakeChannel };
}

export type Tab = ReturnType<typeof createTab>;

export function sessionWrapper(tab: Tab, { strict = false } = {}) {
  return function Wrapper({ children }: { children: ReactNode }) {
    const tree = (
      <QueryClientProvider client={tab.queryClient}>
        <SessionProvider
          session={tab.session}
          client={tab.client}
          hint={tab.hint}
          openChannel={() => tab.channel}
        >
          {children}
        </SessionProvider>
      </QueryClientProvider>
    );
    return strict ? <StrictMode>{tree}</StrictMode> : tree;
  };
}

export function renderWithSession(ui: ReactNode, tab: Tab = createTab(), options = {}) {
  return { tab, ...render(ui, { wrapper: sessionWrapper(tab, options) }) };
}
