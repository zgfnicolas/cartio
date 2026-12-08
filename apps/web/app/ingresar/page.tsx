import type { Metadata } from 'next';
import { Suspense } from 'react';

import { LoginForm } from '@/components/auth/login-form';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

export const metadata: Metadata = {
  title: 'Ingresar · Cartio',
  description: 'Ingresá a Cartio para sumar sellos y dejar reseñas.',
};

/** Lo que se ve mientras el formulario lee `next` de la URL (`useSearchParams` pide Suspense). */
function LoginFormFallback() {
  return (
    <div aria-busy="true" className="flex flex-col gap-4">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-120 flex-col justify-center gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold tracking-tight">Ingresar</h1>
        <p className="text-ink-muted">Entrá para sumar sellos y dejar reseñas.</p>
      </div>
      <Card>
        <Suspense fallback={<LoginFormFallback />}>
          <LoginForm />
        </Suspense>
      </Card>
    </main>
  );
}
