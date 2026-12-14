'use client';

import type { MerchantMembership } from '@cartio/shared';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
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
  if (!user.data) return notice(<p role="status">Cargando…</p>);
  if (!user.data.emailVerified || user.data.role !== 'customer')
    return notice(<p>Verificá tu email para acceder al panel.</p>);
  if (memberships.isPending) return notice(<p role="status">Cargando comercios…</p>);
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
  return <main className="flex flex-col items-start gap-3 p-6">{content}</main>;
}
