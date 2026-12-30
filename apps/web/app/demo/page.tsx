import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { DemoLoginScreen } from '@/components/auth/demo-login-screen';

export const metadata: Metadata = {
  title: 'Probar demo · Cartio',
  description: 'Elegí un rol de prueba para recorrer Cartio en un clic.',
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <AuthShell artwork="feast" liveShowcase className="max-w-2xl">
      <DemoLoginScreen />
    </AuthShell>
  );
}
