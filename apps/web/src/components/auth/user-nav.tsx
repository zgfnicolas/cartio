'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';

import { EmailVerificationNotice } from './email-verification-notice';
import { FormAlert } from './form-alert';

/**
 * Acceso del Usuario en el inicio provisorio: "Ingresar" sin sesión; con sesión, el nombre y "Cerrar
 * sesión", más el aviso de verificación del email si falta (plan #72). Si el logout falla, la
 * sesión sigue abierta y se muestra el error (plan #73, decisión 10).
 */
export function UserNav() {
  const { status, logout } = useSession();
  const user = useCurrentUser();
  const logoutMutation = useMutation({ mutationFn: logout });

  if (status === 'checking') {
    return (
      <div aria-busy="true" className="flex justify-end">
        <span className="sr-only">Cargando tu sesión…</span>
        <Skeleton className="h-11 w-28" />
      </div>
    );
  }

  if (status === 'visitor') {
    return (
      <nav aria-label="Sesión" className="flex justify-end">
        <Button asChild variant="secondary">
          <Link href={routes.login}>Ingresar</Link>
        </Button>
      </nav>
    );
  }

  return (
    <>
      <nav aria-label="Sesión" className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-end gap-3">
          {user.isPending ? (
            <span aria-busy="true">
              <span className="sr-only">Cargando tu nombre…</span>
              <Skeleton className="h-5 w-24" />
            </span>
          ) : (
            <p className="font-sans text-sm font-semibold">
              {user.data ? `Hola, ${user.data.name}` : 'Sesión iniciada'}
            </p>
          )}
          {user.data?.role === 'customer' && (
            <Button asChild variant="secondary">
              <Link href={routes.favorites}>Favoritos</Link>
            </Button>
          )}
          <Button
            variant="secondary"
            loading={logoutMutation.isPending}
            onClick={() => logoutMutation.mutate()}
          >
            Cerrar sesión
          </Button>
        </div>
        <FormAlert error={logoutMutation.error} />
      </nav>
      {/* Plan #72, decisión 8: el único lugar con sesión hasta que haya navegación (#75). */}
      <EmailVerificationNotice />
    </>
  );
}
