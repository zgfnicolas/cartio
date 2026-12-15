import type { Metadata } from 'next';

import { OpenAssistant } from '@/components/assistant/open-assistant';

export const metadata: Metadata = {
  title: 'Asistente · Cartio',
  robots: { index: false },
};

/**
 * El asistente ya no es una pantalla: es un panel sobre cualquier pantalla del cliente (#269).
 * `/asistente` queda para los enlaces viejos y para volver del ingreso: abre el panel sobre el
 * listado de comercios.
 */
export default function AssistantPage() {
  return <OpenAssistant />;
}
