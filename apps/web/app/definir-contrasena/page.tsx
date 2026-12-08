import type { Metadata } from 'next';

import { OwnerWelcome } from '@/components/auth/owner-welcome';

// La URL del mail lleva el token en el fragmento: la página no se indexa.
export const metadata: Metadata = {
  title: 'Definí tu contraseña · Cartio',
  robots: { index: false },
};

export default function SetPasswordPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <OwnerWelcome />
    </main>
  );
}
