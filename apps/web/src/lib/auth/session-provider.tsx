'use client';

// Estado de la sesión para las pantallas (plan #73, decisiones 6, 7, 10 y 11). El token vive en
// `session` (src/lib/api/session.ts); acá se decide si recuperarlo al cargar, se abre y se cierra
// la sesión, y se avisa a las otras pestañas.

import { loginRequestSchema, sessionResponseSchema, type LoginRequest } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { ApiError } from '@/lib/api/api-error';
import { apiClient as defaultApiClient } from '@/lib/api/client';
import { session as defaultSession, refreshLockName, type Session } from '@/lib/api/session';

import { openSessionChannel as defaultOpenChannel, type SessionChannel } from './session-channel';
import { sessionHint as defaultHint, type SessionHint } from './session-hint';
import { tokenSubject } from './token-subject';

export type SessionStatus = 'checking' | 'authenticated' | 'visitor';

type ApiClient = typeof defaultApiClient;

export type SessionContextValue = {
  status: SessionStatus;
  /** Abre la sesión. Rechaza con `ApiError` (`invalid_credentials`, `rate_limited`…). */
  login: (values: LoginRequest) => Promise<void>;
  /** Cierra la sesión. Si la API no confirmó, no borra nada y rechaza con el `ApiError`. */
  logout: () => Promise<void>;
  /**
   * La API ya cerró todas las sesiones (al definir o recuperar la contraseña): borra el token, la
   * marca y la caché, y avisa a las otras pestañas, sin pedirle nada a la API.
   */
  clearLocalSession: () => void;
};

type InternalContextValue = SessionContextValue & { client: ApiClient };

const SessionContext = createContext<InternalContextValue | null>(null);

const isUnauthenticated = (error: unknown): boolean =>
  error instanceof ApiError && error.status === 401;

/** El servidor no conoce el token: siempre renderiza sin sesión. */
const noToken = (): null => null;

export type SessionProviderProps = {
  children: ReactNode;
  /** Se reemplazan en los tests; en la app son los de cada pestaña. */
  session?: Session;
  client?: ApiClient;
  hint?: SessionHint;
  openChannel?: () => SessionChannel;
};

export function SessionProvider({
  children,
  session = defaultSession,
  client = defaultApiClient,
  hint = defaultHint,
  openChannel = defaultOpenChannel,
}: SessionProviderProps) {
  const queryClient = useQueryClient();
  const token = useSyncExternalStore(session.subscribe, session.getAccessToken, noToken);
  // Empieza en `checking` también en el navegador: el HTML del servidor no sabe de la marca.
  const [restoring, setRestoring] = useState(true);
  const channelRef = useRef<SessionChannel | null>(null);

  // Un refresh con 401 (al cargar o en cualquier pedido con `auth: true`): la marca ya no vale, y
  // los datos de esa sesión no se muestran más.
  useEffect(
    () =>
      session.onSessionExpired(() => {
        hint.clear();
        queryClient.clear();
      }),
    [session, hint, queryClient],
  );

  // Si el token pasa a ser de otro Usuario (un login en otra pestaña, una cookie que ganó otro
  // Usuario), la caché se descarta en el momento, antes del próximo render: nunca se muestran datos
  // de un Usuario con el token de otro. Un refresh del mismo Usuario la conserva. Si un `sub` no se
  // puede leer, se toma como otro Usuario: ante la duda, se descarta.
  useEffect(() => {
    let previous = session.getAccessToken();
    return session.subscribe(() => {
      const next = session.getAccessToken();
      if (previous !== null && next !== null) {
        const before = tokenSubject(previous);
        const after = tokenSubject(next);
        if (before === null || after === null || before !== after) queryClient.clear();
      }
      previous = next;
    });
  }, [session, queryClient]);

  useEffect(() => {
    const channel = openChannel();
    channelRef.current = channel;
    const unsubscribe = channel.subscribe((message) => {
      if (message === 'logout') {
        session.clearSession();
        queryClient.clear();
        return;
      }
      // Otra pestaña ingresó, quizás con otro Usuario: la cookie ahora es la de ese login. Se renueva
      // el token sin pasar por "sin sesión" (RequireSession mandaría al login); si cambió el
      // Usuario, la suscripción de arriba descarta la caché. Web Locks turna el refresh.
      session.refreshSession().catch(() => undefined);
    });
    return () => {
      unsubscribe();
      channel.close();
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [openChannel, session, queryClient]);

  // Recupera la sesión al cargar, solo si en este navegador hubo un login. En Strict Mode el efecto
  // corre dos veces, pero `refreshSession` comparte el pedido en curso: sale uno solo.
  useEffect(() => {
    async function restore(): Promise<void> {
      if (session.getAccessToken() !== null || !hint.has()) return;
      try {
        await session.refreshSession();
      } catch (error) {
        // Con la red caída o un 5xx la marca queda: al recargar se vuelve a intentar.
        if (isUnauthenticated(error)) hint.clear();
      }
    }
    void restore().finally(() => setRestoring(false));
  }, [session, hint]);

  const value = useMemo<InternalContextValue>(() => {
    const status: SessionStatus =
      token !== null ? 'authenticated' : restoring ? 'checking' : 'visitor';

    async function login(values: LoginRequest): Promise<void> {
      // El login también rota la cookie: va con el mismo candado que el refresh, así no se cruza
      // con el de otra pestaña y la cookie que queda es la del token que se guarda.
      const signIn = async (): Promise<void> => {
        const { accessToken } = await client.post('/auth/login', {
          request: loginRequestSchema,
          body: values,
          response: sessionResponseSchema,
        });
        // Nada de una sesión anterior (otro Usuario, una que venció) se mezcla con la nueva.
        queryClient.clear();
        session.setAccessToken(accessToken);
        hint.set();
      };
      const locks: LockManager | undefined = globalThis.navigator?.locks;
      await (locks ? locks.request(refreshLockName, signIn) : signIn());
      channelRef.current?.post('login');
    }

    function clearLocalSession(): void {
      session.clearSession();
      hint.clear();
      queryClient.clear();
      channelRef.current?.post('logout');
    }

    async function logout(): Promise<void> {
      try {
        await client.post('/auth/logout');
      } catch (error) {
        // Un 401 es que la sesión ya no existía: el resultado es el mismo. Cualquier otro error
        // deja todo como estaba, porque la cookie seguiría viva y al recargar la sesión volvería.
        if (!isUnauthenticated(error)) throw error;
      }
      clearLocalSession();
    }

    return { status, login, logout, clearLocalSession, client };
  }, [token, restoring, client, session, hint, queryClient]);

  return <SessionContext value={value}>{children}</SessionContext>;
}

function useSessionContext(): InternalContextValue {
  const value = useContext(SessionContext);
  if (value === null) throw new Error('useSession se usa dentro de <SessionProvider>');
  return value;
}

/** Estado de la sesión, `login`, `logout` y `clearLocalSession`. El perfil se pide aparte con `useCurrentUser`. */
export function useSession(): SessionContextValue {
  const { status, login, logout, clearLocalSession } = useSessionContext();
  return { status, login, logout, clearLocalSession };
}

/** El cliente de la API del provider, para los hooks de este módulo. */
export function useSessionApiClient(): ApiClient {
  return useSessionContext().client;
}
