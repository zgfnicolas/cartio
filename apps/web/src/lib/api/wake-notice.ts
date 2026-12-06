'use client';

// RNF-10: el arranque en frío de Render puede tardar decenas de segundos. El aviso sale por
// tiempo y no por error: aparece cuando un pedido lleva más de 3 s, esperas entre reintentos
// incluidas, y se va cuando terminan todos los lentos.

export const slowRequestMs = 3_000;

type Listener = () => void;

export function createWakeNotice({ delayMs = slowRequestMs }: { delayMs?: number } = {}) {
  let slowRequests = 0;
  const listeners = new Set<Listener>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  return {
    /** Marca el comienzo de un pedido. Devuelve la función que hay que llamar al terminar. */
    start: (): (() => void) => {
      let slow = false;
      let finished = false;
      const timer = setTimeout(() => {
        slow = true;
        slowRequests += 1;
        notify();
      }, delayMs);
      return () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (!slow) return;
        slowRequests -= 1;
        notify();
      };
    },
    isVisible: (): boolean => slowRequests > 0,
    subscribe: (listener: Listener): (() => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type WakeNotice = ReturnType<typeof createWakeNotice>;

export const wakeNotice = createWakeNotice();
