import type { Metadata } from 'next';

import { RegisterScreen } from '@/components/auth/register-screen';

export const metadata: Metadata = {
  title: 'Registrarse · Cartio',
  description: 'Registrate en Cartio para sumar sellos en tus comercios y dejar reseñas.',
};

export default function RegisterPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <RegisterScreen />
    </main>
  );
}
