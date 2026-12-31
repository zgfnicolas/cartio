import type { Metadata } from 'next';

import { ChangePasswordScreen } from '@/components/profile/change-password-screen';

export const metadata: Metadata = {
  title: 'Contraseña · Cartio',
  // Una pantalla con sesión: no tiene nada que indexar.
  robots: { index: false },
};

export default function SecurityPage() {
  return <ChangePasswordScreen />;
}
