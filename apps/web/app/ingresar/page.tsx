import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthCard, AuthFooter, AuthShell, AuthTabs } from '@/components/auth/auth-layout';
import { LoginForm } from '@/components/auth/login-form';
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
    <AuthShell liveShowcase>
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold tracking-tight text-balance">
          Tus sellos, en una sola cuenta
        </h1>
        <p className="text-ink-muted">
          Entrá para sumar sellos y canjear recompensas en tus comercios.
        </p>
      </div>
      <AuthCard>
        <AuthTabs current="login" />
        <Suspense fallback={<LoginFormFallback />}>
          <LoginForm />
        </Suspense>
      </AuthCard>
      <AuthFooter showMerchantOnboardingLink>
        Los menús se ven sin registrarte. La cuenta es para sumar sellos, canjear y reseñar.
      </AuthFooter>
    </AuthShell>
  );
}
