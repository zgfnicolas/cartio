'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { AssistantPanel } from '@/components/assistant/assistant-panel';
import { AssistantProvider } from '@/components/assistant/assistant-provider';
import { EmailVerificationNotice } from '@/components/auth/email-verification-notice';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { UserLocationProvider, useSharedUserLocation } from '@/lib/merchants/user-location-context';
import {
  navigationAudiencesFor,
  navigationFor,
  topNavigationFor,
} from '@/lib/navigation/destinations';
import { NavigationLockProvider, useNavigationLock } from '@/lib/navigation/navigation-lock';
import { useSessionRole } from '@/lib/navigation/use-session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { AppFooter } from './app-footer';
import { AreaSelectorDialog } from './area-selector-dialog';
import { BottomNav, bottomNavOffsetClass } from './bottom-nav';
import { CONTENT_ID, SkipLink } from './skip-link';
import { TopNav } from './top-nav';

/**
 * Pantallas de autenticación y alta que se recorren de corrido: mantienen `TopNav` y `AppFooter`
 * para orientar y permitir volver rápido, pero ocultan la barra inferior móvil, el aviso global de
 * verificación y el botón flotante del asistente.
 */
const authStepRoutes = [
  routes.login,
  routes.demo,
  routes.merchantOnboarding,
  routes.register,
  routes.resetPassword,
  routes.setPassword,
  routes.verifyEmail,
] as const;

const cashierRoutes = [routes.cashier] as const;
const ownerPanelRoutes = [routes.ownerPanel] as const;
const adminRoutes = ['/admin'] as const;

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

/** `TopNav` está disponible en todas las vistas (en `/escanear` y `/mi-qr`, solo desde `md`). */
export function hasNavigation(pathname: string): boolean {
  void pathname;
  return true;
}

/** El pie común se muestra en toda la app salvo en Modo caja y en los flujos de QR/escáner. */
export function hasFooter(pathname: string): boolean {
  return !isFlowRoute(pathname) && !matchesRoute(pathname, cashierRoutes);
}

/**
 * Navegación común de la app (plan #186, #400, #404): barra superior global (en el celular, logo y
 * selector de zona aproximada), barra inferior del celular en pantallas de cliente y el pie común
 * en toda la app salvo `/caja`, `/escanear` y `/mi-qr`.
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
        <NavigationLockProvider>
          <Shell status={status} user={user}>
            {children}
          </Shell>
        </NavigationLockProvider>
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
  const sessionRole = useSessionRole(user.data);
  const { locked: navigationLocked } = useNavigationLock();
  const { areaDialogOpen, setAreaDialogOpen } = useSharedUserLocation();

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

  const inFlow = isFlowRoute(pathname);
  const inAuthStep = matchesRoute(pathname, authStepRoutes);
  const inCashier = matchesRoute(pathname, cashierRoutes);
  const inOwnerPanel = matchesRoute(pathname, ownerPanelRoutes);
  const inOwnerMerchantWorkspace = pathname.startsWith(`${routes.ownerPanel}/`);
  const inAdmin = matchesRoute(pathname, adminRoutes);

  const showFooter = hasFooter(pathname);
  const showClientBottomNav = !inFlow && !inAuthStep && !inCashier && !inOwnerPanel && !inAdmin;
  const reserveBottomNavOffset = showClientBottomNav || inOwnerMerchantWorkspace;
  const showNotice = !inAuthStep && !matchesRoute(pathname, routesWithOwnVerificationNotice);
  // El asistente (#269) es para Clientes; el visitante ve el botón y se le pide ingresar. No va en
  // los flujos, pasos de cuenta, caja, paneles operativos ni para el administrador (RN-27).
  const showAssistant =
    !inFlow &&
    !inAuthStep &&
    !inCashier &&
    !inOwnerPanel &&
    !inAdmin &&
    (status === 'visitor' || (status === 'authenticated' && user.data?.role === 'customer'));

  return (
    // Columna de alto completo: las pantallas que viven acá ocupan el resto con `flex-1`, no con
    // `min-h-dvh`, que sumaría el alto del encabezado y haría scroll de más.
    <div className="flex min-h-dvh flex-col">
      <SkipLink />
      {/* En un flujo la barra superior es solo de escritorio: en el celular manda el `FlowHeader`.
          Se monta directo en el flex columna para que `sticky top-0` no quede encerrado en un wrapper (#423). */}
      {!(inCashier && navigationLocked) && (
        <TopNav
          className={cn(inFlow && 'hidden md:block')}
          renderAreaDialog={false}
          items={top}
          account={account}
          user={
            user.data && {
              name: user.data.name,
              photoUrl: user.data.photoUrl,
              emailVerified: user.data.emailVerified,
              role: user.data.role,
            }
          }
          userFailed={user.isError}
          sessionRole={sessionRole}
        />
      )}
      {/* Con sesión y el email sin verificar (RN-22); si no corresponde, no renderiza nada. */}
      {showNotice && (
        <div className="no-print mx-auto w-full max-w-5xl px-4 pt-4 empty:hidden">
          <EmailVerificationNotice />
        </div>
      )}
      <div className={cn('flex flex-1 flex-col', reserveBottomNavOffset && bottomNavOffsetClass)}>
        <div id={CONTENT_ID} className="flex flex-1 flex-col">
          {children}
        </div>
        {showFooter && <AppFooter pathname={pathname} audiences={footerAudiences} />}
      </div>
      {showClientBottomNav && <BottomNav items={bottom} account={account} />}
      {showAssistant && <AssistantPanel />}
      <AreaSelectorDialog open={areaDialogOpen} onOpenChange={setAreaDialogOpen} />
    </div>
  );
}
