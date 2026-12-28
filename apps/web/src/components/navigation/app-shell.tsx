'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { AssistantProvider } from '@/components/assistant/assistant-provider';
import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { UserLocationProvider } from '@/lib/merchants/user-location-context';
import {
  navigationAudiencesFor,
  navigationFor,
  topNavigationFor,
} from '@/lib/navigation/destinations';
import { useSessionRole } from '@/lib/navigation/use-session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { AppFooter } from './app-footer';
import { BottomNav, bottomNavOffsetClass } from './bottom-nav';
import { TopNav } from './top-nav';

/**
 * Pantallas sin navegación: el ingreso y los pasos de las cuentas, que se hacen de corrido y no
 * ofrecen a dónde ir (docs/screens.md › "sin barra de navegación en el ingreso").
 */
const routesWithoutNavigation = [
  routes.login,
  routes.demo,
  routes.merchantOnboarding,
  routes.register,
  routes.resetPassword,
  routes.setPassword,
  routes.verifyEmail,
  routes.cashier,
  routes.ownerPanel,
  '/admin',
] as const;

/**
 * Pantallas que ya explican por sí mismas que falta verificar el email (RN-22), en el centro de la
 * pantalla y bloqueando lo que ofrecen: el aviso de arriba las repetiría.
 */
const routesWithOwnVerificationNotice = [routes.myQr, routes.scan] as const;

/**
 * Flujos con encabezado "✕ título" (docs/screens.md › Encabezados de celular): en el celular van
 * sin barra superior ni inferior, el encabezado de la pantalla las reemplaza (#208). En escritorio
 * queda la barra superior, que ya ofrece a dónde ir. En ningún tamaño llevan footer (plan #187).
 */
const flowRoutes = [routes.scan, routes.myQr] as const;

/** Si `pathname` es una de las rutas o una que cuelga de ellas. */
function matchesRoute(pathname: string, paths: readonly string[]): boolean {
  return paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export function isFlowRoute(pathname: string): boolean {
  return matchesRoute(pathname, flowRoutes);
}

export function hasNavigation(pathname: string): boolean {
  return !matchesRoute(pathname, routesWithoutNavigation);
}

/**
 * Navegación común de la app (plan #186, #400): barra superior (en el celular, logo y selector de
 * zona aproximada), barra inferior del celular y, entre las dos, la pantalla y el pie común (plan
 * #187). Reserva el alto de la barra inferior debajo del pie para que no tape nada. Con la sesión
 * sin resolver muestra las barras con la cuenta en esqueleto, así nada salta al llegar. Las rutas
 * de flujo (`flowRoutes`) van sin barras en el celular y sin pie en ningún tamaño. Los paneles del
 * dueño y del administrador la reemplazan cuando existan sus pantallas.
 *
 * También guarda la conversación del asistente (#269), por encima de las pantallas: sobrevive a los
 * cambios de pantalla y `/asistente` puede abrir el panel.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const user = useCurrentUser();
  return (
    <UserLocationProvider sessionStatus={status} sessionUserId={user.data?.id}>
      <AssistantProvider>
        <Shell status={status} user={user}>
          {children}
        </Shell>
      </AssistantProvider>
    </UserLocationProvider>
  );
}

function Shell({
  children,
  status,
  user,
}: {
  children: ReactNode;
  status: ReturnType<typeof useSession>['status'];
  user: ReturnType<typeof useCurrentUser>;
}) {
  const pathname = usePathname();
  // Sin barras (paneles, ingreso) no se piden las membresías.
  const sessionRole = useSessionRole(hasNavigation(pathname) ? user.data : undefined);

  if (!hasNavigation(pathname)) return <>{children}</>;

  const { bottom, account } = navigationFor({
    status,
    role: user.data?.role,
    pathname,
  });
  const top = topNavigationFor({
    status,
    role: user.data?.role,
    sessionRole,
    pathname,
  });
  const footerAudiences = navigationAudiencesFor(status, user.data?.role);

  const showNotice = !matchesRoute(pathname, routesWithOwnVerificationNotice);
  const inFlow = isFlowRoute(pathname);
  // El asistente (#269) es para Clientes; el visitante ve el botón y se le pide ingresar. No va en
  // los flujos ni para el administrador (RN-27).
  const showAssistant =
    !inFlow &&
    (status === 'visitor' || (status === 'authenticated' && user.data?.role === 'customer'));

  return (
    // Columna de alto completo: las pantallas que viven acá ocupan el resto con `flex-1`, no con
    // `min-h-dvh`, que sumaría el alto del encabezado y haría scroll de más.
    <div className="flex min-h-dvh flex-col">
      {/* En un flujo la barra superior es solo de escritorio: en el celular manda el `FlowHeader`. */}
      <div className={cn(inFlow && 'hidden md:block')}>
        <TopNav
          items={top}
          account={account}
          user={
            user.data && {
              name: user.data.name,
              photoUrl: user.data.photoUrl,
              emailVerified: user.data.emailVerified,
            }
          }
          userFailed={user.isError}
          sessionRole={sessionRole}
        />
      </div>
      {/* Con sesión y el email sin verificar (RN-22); si no corresponde, no renderiza nada. */}
      {showNotice && (
        <div className="mx-auto w-full max-w-5xl px-4 pt-4 empty:hidden">
          <EmailVerificationNotice />
        </div>
      )}
      <div className={cn('flex flex-1 flex-col', !inFlow && bottomNavOffsetClass)}>
        <div className="flex flex-1 flex-col">{children}</div>
        {!inFlow && <AppFooter pathname={pathname} audiences={footerAudiences} />}
      </div>
      {!inFlow && <BottomNav items={bottom} account={account} />}
      {showAssistant && <AssistantPanel />}
    </div>
  );
}
