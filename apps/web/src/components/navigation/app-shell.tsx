'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { navigationFor } from '@/lib/navigation/destinations';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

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

/**
 * Pantallas que ya explican por sí mismas que falta verificar el email (RN-22), en el centro de la
 * pantalla y bloqueando lo que ofrecen: el aviso de arriba las repetiría.
 */
const routesWithOwnVerificationNotice = [routes.myQr, routes.scan] as const;

/**
 * Flujos de "Sumar sello" (`05b`, `05c`, `05-sello-mobile`): a pantalla completa en el celular,
 * con solo la barra "✕ Título" de la pantalla; sin el logo ni la barra inferior. Desde `md` llevan
 * la barra superior de siempre. Es otra lista que `routesWithOwnVerificationNotice`, aunque hoy
 * tengan las mismas rutas: una decide la navegación y la otra el aviso.
 */
const flowRoutes = [routes.myQr, routes.scan] as const;

/** Si `pathname` es una de las rutas o una que cuelga de ellas. */
function matchesRoute(pathname: string, paths: readonly string[]): boolean {
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function hasNavigation(pathname: string): boolean {
  return !matchesRoute(pathname, routesWithoutNavigation);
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

  const showNotice = !matchesRoute(pathname, routesWithOwnVerificationNotice);
  const isFlow = matchesRoute(pathname, flowRoutes);

  return (
    // Columna de alto completo: las pantallas que viven acá ocupan el resto con `flex-1`, no con
    // `min-h-dvh`, que sumaría el alto del encabezado y haría scroll de más.
    <div className="flex min-h-dvh flex-col">
      {/* En un flujo, la barra superior (con el logo) solo se ve desde `md`. */}
      <div className={cn(isFlow && 'max-md:hidden')}>
        <TopNav
          items={top}
          account={account}
          user={user.data && { name: user.data.name, photoUrl: user.data.photoUrl }}
          userFailed={user.isError}
        />
      </div>
      {/* Con sesión y el email sin verificar (RN-22); si no corresponde, no renderiza nada. */}
      {showNotice && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-4 empty:hidden">
          <EmailVerificationNotice />
        </div>
      )}
      <div className={cn('flex flex-1 flex-col', !isFlow && bottomNavOffsetClass)}>{children}</div>
      {/* En un flujo no hay barra inferior: desde `md` ya estaba oculta, y debajo la reemplaza el "✕". */}
      {!isFlow && <BottomNav items={bottom} account={account} />}
    </div>
  );
}
