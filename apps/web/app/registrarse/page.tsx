import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { RegisterScreen } from '@/components/auth/register-screen';
import { routes } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Registrarse · Cartio',
  description: 'Registrate en Cartio para sumar sellos en tus comercios y dejar reseñas.',
  path: routes.register,
});

export default function RegisterPage() {
  return (
    <AuthShell liveShowcase>
      <RegisterScreen />
    </AuthShell>
  );
}
