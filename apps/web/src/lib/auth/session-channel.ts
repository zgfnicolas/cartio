'use client';

// Aviso entre pestañas de que se abrió o se cerró la sesión (plan #73, decisión 11). No es una
// barrera de seguridad: el access token de otra pestaña igual vence a los 15 min. Sirve para no
// seguir mostrando datos de una sesión cerrada.

const channelName = 'cartio-session';

export type SessionMessage = 'login' | 'logout';

export type SessionChannel = {
  post(message: SessionMessage): void;
  subscribe(listener: (message: SessionMessage) => void): () => void;
  close(): void;
};

const isSessionMessage = (data: unknown): data is SessionMessage =>
  data === 'login' || data === 'logout';

const noopChannel: SessionChannel = {
  post: () => undefined,
  subscribe: () => () => undefined,
  close: () => undefined,
};

/** Sin `BroadcastChannel` cada pestaña queda por su cuenta, sin errores. */
export function openSessionChannel(): SessionChannel {
  if (typeof BroadcastChannel === 'undefined') return noopChannel;
  const channel = new BroadcastChannel(channelName);
  return {
    post: (message) => channel.postMessage(message),
    subscribe(listener) {
      // Cualquier otro mensaje con el mismo nombre de canal se ignora.
      const onMessage = (event: MessageEvent<unknown>) => {
        if (isSessionMessage(event.data)) listener(event.data);
      };
      channel.addEventListener('message', onMessage);
      return () => channel.removeEventListener('message', onMessage);
    },
    close: () => channel.close(),
  };
}
