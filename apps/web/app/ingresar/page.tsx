import type { Metadata } from 'next';
import { Suspense } from 'react';

import { AuthCard, AuthShell, AuthTabs } from '@/components/auth/auth-layout';
import { LoginForm } from '@/components/auth/login-form';
import { Skeleton } from '@/components/ui/skeleton';
import { routes } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Ingresar · Cartio',
  description: 'Ingresá a Cartio para sumar sellos y dejar reseñas.',
  path: routes.login,
});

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
      <h1 className="sr-only">Iniciar sesión</h1>
      <AuthCard>
        <AuthTabs current="login" />
        <Suspense fallback={<LoginFormFallback />}>
          <LoginForm />
        </Suspense>
      </AuthCard>
    </AuthShell>
  );
}
