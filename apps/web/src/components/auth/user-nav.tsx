'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';

import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';

import { EmailVerificationNotice } from './email-verification-notice';
import { FormAlert } from './form-alert';

/**
 * Acceso del Usuario en el inicio provisorio: "Ingresar" sin sesión; con sesión, el saludo (que lleva
 * al perfil, plan #74) y "Cerrar sesión", más el aviso de verificación del email si falta (plan
 * #72). Si el logout falla, la sesión sigue abierta y se muestra el error (plan #73, decisión 10).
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
          ) : user.data ? (
            // Plan #74, decisión 13: el saludo lleva al perfil hasta que haya navegación (#75).
            // El subrayado y el azul van solo en el texto: si los lleva el enlace, el avatar (un
            // elemento flex) los hereda y la inicial se ve como un link.
            <Link
              href={routes.profile}
              title={user.data.name}
              className="inline-flex min-h-11 max-w-full min-w-0 items-center gap-2 font-sans text-sm font-semibold"
            >
              <UserAvatar name={user.data.name} photoUrl={user.data.photoUrl} alt="" size="sm" />
              {/* Un nombre largo se corta con "…" en una línea; el lector de pantalla lo lee entero. */}
              <span className="max-w-40 truncate text-blue underline underline-offset-4 sm:max-w-64">{`Hola, ${user.data.name}`}</span>
            </Link>
          ) : (
            <p className="font-sans text-sm font-semibold">Sesión iniciada</p>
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
