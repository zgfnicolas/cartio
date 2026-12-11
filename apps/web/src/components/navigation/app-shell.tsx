'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { navigationFor } from '@/lib/navigation/destinations';
import { routes } from '@/lib/routes';

import { BottomNav, bottomNavOffsetClass } from './bottom-nav';
import { TopNav } from './top-nav';

/**
 * Pantallas sin navegación: el ingreso y los pasos de las cuentas, que se hacen de corrido y no
 * ofrecen a dónde ir (docs/screens.md › "sin barra de navegación en el ingreso").
 */
const routesWithoutNavigation = [
  routes.login,
  routes.register,
  routes.resetPassword,
  routes.setPassword,
  routes.verifyEmail,
] as const;

export function hasNavigation(pathname: string): boolean {
  return !routesWithoutNavigation.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
}

/**
 * Navegación común de la app (plan #186): barra superior (en el celular, solo el logo), barra
 * inferior del celular y, entre las dos, la pantalla. Reserva el alto de la barra inferior para que
 * no tape el último contenido. Con la sesión sin resolver muestra las barras con la cuenta en
 * esqueleto, así nada salta al llegar. Los paneles del dueño y del admin la reemplazan cuando
 * existan sus pantallas.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { status } = useSession();
  const user = useCurrentUser();

  if (!hasNavigation(pathname)) return <>{children}</>;

  const { bottom, top, account } = navigationFor({
    status,
    role: user.data?.role,
    pathname,
  });

  return (
    <>
      <TopNav
        items={top}
        account={account}
        user={user.data && { name: user.data.name, photoUrl: user.data.photoUrl }}
      />
      <div className={bottomNavOffsetClass}>{children}</div>
      <BottomNav items={bottom} account={account} />
    </>
  );
}
