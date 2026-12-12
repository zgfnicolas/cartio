import type { Metadata } from 'next';

import { AuthShell } from '@/components/auth/auth-layout';
import { EmailVerification } from '@/components/auth/email-verification';

// La URL del mail lleva el token en el fragmento: la página no se indexa.
export const metadata: Metadata = {
  title: 'Verificá tu email · Cartio',
  robots: { index: false },
};

export default function EmailVerificationPage() {
  return (
    <AuthShell>
      <EmailVerification />
    </AuthShell>
  );
}
