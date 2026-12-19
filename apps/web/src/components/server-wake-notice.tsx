'use client';

import { useSyncExternalStore } from 'react';

import { wakeNotice } from '@/lib/api/wake-notice';

/**
 * RNF-10: avisa que el servidor está arrancando cuando algún pedido lleva más de 3 s. La región
 * `role="status"` está siempre en el DOM, vacía, para que el lector de pantalla anuncie el texto
 * cuando aparece. Se monta una vez, en `app/providers.tsx`.
 */
export function ServerWakeNotice() {
  // En el servidor no hay pedidos en curso: arranca oculto y se muestra al hidratar.
  const visible = useSyncExternalStore(wakeNotice.subscribe, wakeNotice.isVisible, () => false);

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4"
    >
      {visible && (
        <p className="border-ink bg-orange-soft text-ink shadow-md rounded-md border-2 px-4 py-3 text-base font-medium">
          Estamos despertando el servidor… Puede tardar cerca de un minuto.
        </p>
      )}
    </div>
  );
}
