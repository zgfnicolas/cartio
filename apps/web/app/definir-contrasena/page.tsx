import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { OwnerWelcome } from '@/components/auth/owner-welcome';

// La URL del mail lleva el token en el fragmento: la página no se indexa.
export const metadata: Metadata = {
  title: 'Definí tu contraseña · Cartio',
  robots: { index: false },
};

export default function SetPasswordPage() {
  return (
    <AuthShell>
      <OwnerWelcome />
    </AuthShell>
  );
}
