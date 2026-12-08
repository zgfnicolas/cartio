import type { Metadata } from 'next';

import { EmailVerification } from '@/components/auth/email-verification';

// La URL del mail lleva el token en el fragmento: la página no se indexa.
export const metadata: Metadata = {
  title: 'Verificá tu email · Cartio',
  robots: { index: false },
};

export default function EmailVerificationPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <EmailVerification />
    </main>
  );
}
