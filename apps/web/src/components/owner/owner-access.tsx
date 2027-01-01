'use client';

import type { MerchantMembership } from '@cartio/shared';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { accessDenied } from '@/lib/owner/access-denied';

/**
 * Resuelve la sesión y los comercios propios antes de mostrar el panel. No es una barrera de
 * seguridad: la que decide es la API (docs/roles.md).
 */
export function OwnerAccess({
  children,
}: {
  children: (owned: MerchantMembership[]) => ReactNode;
}) {
  const user = useCurrentUser();
  const memberships = useMerchantMemberships(
    user.data?.role === 'customer' && user.data.emailVerified,
  );

  if (user.isError && (!user.data || accessDenied(user.error)))
    return notice(<p role="alert">No pudimos cargar tu sesión.</p>);
  if (!user.data)
    return notice(
      <div role="status" aria-busy="true" className="flex w-full max-w-4xl flex-col gap-4">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-10 w-56" />
        <Skeleton className="h-48 w-full rounded-md" />
      </div>,
    );
  if (!user.data.emailVerified || user.data.role !== 'customer')
    return notice(<p>Verificá tu email para acceder al panel.</p>);
  if (memberships.isPending)
    return notice(
      <div role="status" aria-busy="true" className="flex w-full max-w-4xl flex-col gap-4">
        <span className="sr-only">Cargando comercios…</span>
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-20 w-full rounded-md" />
        <Skeleton className="h-20 w-full rounded-md" />
      </div>,
    );
  if (memberships.isError && (!memberships.data || accessDenied(memberships.error)))
    return notice(
      <>
        <p role="alert">No pudimos cargar tus comercios.</p>
        <Button onClick={() => void memberships.refetch()}>Reintentar</Button>
      </>,
    );

  return children((memberships.data?.items ?? []).filter((item) => item.role === 'owner'));
}

function notice(content: ReactNode) {
  // Cargando y error también son la pantalla: llevan su `h1`.
  return (
    <main className="flex flex-col items-start gap-3 p-6">
      <h1 className="font-display text-2xl font-extrabold">Panel del comercio</h1>
      {content}
    </main>
  );
}
