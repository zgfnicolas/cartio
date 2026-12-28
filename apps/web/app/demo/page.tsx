import type { Metadata } from 'next';

import { AuthFooter, AuthShell } from '@/components/auth/auth-layout';
import { DemoLoginScreen } from '@/components/auth/demo-login-screen';

export const metadata: Metadata = {
  title: 'Probar demo · Cartio',
  description: 'Elegí un rol de prueba para recorrer Cartio en un clic.',
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return (
    <AuthShell artwork="feast" className="max-w-4xl">
      <DemoLoginScreen />
      <AuthFooter>
        Cuentas de demostración con datos ficticios para evaluar cada recorrido de Cartio.
      </AuthFooter>
    </AuthShell>
  );
}
