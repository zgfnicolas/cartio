import type { Metadata } from 'next';

import { SessionsScreen } from '@/components/profile/sessions-screen';

export const metadata: Metadata = {
  title: 'Sesiones · Cartio',
  // Una pantalla con sesión: no tiene nada que indexar.
  robots: { index: false },
};

export default function SessionsPage() {
  return <SessionsScreen />;
}
