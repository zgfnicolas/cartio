import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { RegisterScreen } from '@/components/auth/register-screen';

export const metadata: Metadata = {
  title: 'Registrarse · Cartio',
  description: 'Registrate en Cartio para sumar sellos en tus comercios y dejar reseñas.',
};

export default function RegisterPage() {
  return (
    <AuthShell liveShowcase>
      <RegisterScreen />
    </AuthShell>
  );
}
