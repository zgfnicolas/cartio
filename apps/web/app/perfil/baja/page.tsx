import type { Metadata } from 'next';

import { DeactivationScreen } from '@/components/profile/deactivation-screen';

export const metadata: Metadata = {
  title: 'Darme de baja · Cartio',
  // Una pantalla con sesión: no tiene nada que indexar.
  robots: { index: false },
};

export default function DeactivationPage() {
  return <DeactivationScreen />;
}
