'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { loginPath } from '@/lib/routes';

/**
 * Muestra a los hijos solo con sesión (plan #73, decisión 8). Mientras se recupera la sesión,
 * un esqueleto; sin sesión, lleva al login con la ruta actual en `next`. No es una barrera de
 * seguridad: la que decide es la API (ADR 0004).
 */
export function RequireSession({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status !== 'visitor') return;
    const { pathname, search } = window.location;
    router.replace(loginPath(`${pathname}${search}`));
  }, [status, router]);

  if (status === 'authenticated') return children;

  return (
    <div aria-busy="true" className="mx-auto flex w-full max-w-120 flex-col gap-4 px-4 py-12">
      <span className="sr-only">Cargando…</span>
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-32 w-full" />
    </div>
  );
}
