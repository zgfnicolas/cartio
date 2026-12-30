import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { PasswordRecovery } from '@/components/auth/password-recovery';

// La URL del mail lleva el token en el fragmento: la página no se indexa.
export const metadata: Metadata = {
  title: 'Recuperar contraseña · Cartio',
  robots: { index: false },
};

export default function PasswordRecoveryPage() {
  return (
    <AuthShell liveShowcase>
      <PasswordRecovery />
    </AuthShell>
  );
}
