'use client';

import type { ProfileResponse } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { LogOut, Menu, UserRound, UserX } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import {
  WorkspaceSidebar,
  type WorkspaceSidebarGroup,
} from '@/components/navigation/workspace-sidebar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useSession } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { accountAccessItemsFor } from '@/lib/navigation/destinations';
import type { SessionRole } from '@/lib/navigation/session-role';
import { useSessionRole } from '@/lib/navigation/use-session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { RoleBadge } from './role-badge';
import { UserAvatar } from './user-avatar';

function buildProfileGroups({
  role,
  sessionRole,
  emailVerified,
  pathname,
}: {
  role: ProfileResponse['role'];
  sessionRole: SessionRole | undefined;
  emailVerified: boolean;
  pathname: string;
}): WorkspaceSidebarGroup[] {
  // RN-22, RN-27: el filtrado por email verificado y roles excluyentes vive en accountAccessItemsFor.
  const items = accountAccessItemsFor({
    role,
    sessionRole,
    emailVerified,
    pathname,
    includeProfileLink: false,
  });
  const generalItems = items.filter((item) => item.section === 'general');
  const operationalItems = items.filter((item) => item.section === 'operational');
  const securityItems = items.filter((item) => item.section === 'security');

  const groups: WorkspaceSidebarGroup[] = [
    {
      id: 'account',
      ariaLabel: 'Cuenta',
      title: 'Mi cuenta',
      items: [
        {
          id: 'profile',
          label: 'Mi perfil',
          href: routes.profile,
          icon: UserRound,
          current: pathname === routes.profile,
        },
      ],
    },
  ];

  // RN-27: el admin no ve destinos de cliente; ve únicamente su bloque de gestión.
  if (role === 'customer') {
    const accessItems = [...generalItems, ...operationalItems];
    if (accessItems.length > 0) {
      groups.push({
        id: 'access',
        ariaLabel: 'Tus accesos',
        title: 'Tus accesos',
        items: accessItems,
      });
    }
  } else if (operationalItems.length > 0) {
    groups.push({
      id: 'management',
      ariaLabel: 'Gestión',
      title: 'Gestión',
      items: operationalItems,
    });
  }

  // #382: todos los roles ven dónde está abierta su cuenta.
  if (securityItems.length > 0) {
    groups.push({
      id: 'security',
      ariaLabel: 'Seguridad',
      title: 'Seguridad',
      items: securityItems,
    });
  }

  return groups;
}

function SidebarAccountActions({
  role,
  collapsed,
  showAdminNotice = true,
  isPending,
  onLogout,
  onNavigate,
}: {
  role: ProfileResponse['role'];
  collapsed: boolean;
  showAdminNotice?: boolean | undefined;
  isPending: boolean;
  onLogout: () => void;
  onNavigate?: (() => void) | undefined;
}) {
  if (collapsed) {
    return (
      <>
        <button
          type="button"
          aria-label="Cerrar sesión"
          title="Cerrar sesión"
          disabled={isPending}
          onClick={onLogout}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-ink bg-paper text-ink transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:opacity-60"
        >
          <LogOut aria-hidden="true" className="size-5" />
        </button>
        {/* RN-23, RN-27: el administrador no puede darse de baja desde la web. */}
        {role === 'customer' && (
          <Link
            href={routes.deactivation}
            aria-label="Darme de baja"
            title="Darme de baja"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-error transition-colors hover:border-error hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          >
            <UserX aria-hidden="true" className="size-5" />
          </Link>
        )}
      </>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        loading={isPending}
        onClick={onLogout}
        className="w-full justify-start"
      >
        <LogOut aria-hidden="true" />
        <span>Cerrar sesión</span>
      </Button>
      {/* RN-23, RN-27: el administrador no puede darse de baja desde la web. */}
      {role === 'customer' ? (
        <Link
          href={routes.deactivation}
          {...(onNavigate ? { onClick: onNavigate } : {})}
          className="flex min-h-11 items-center gap-2.5 rounded-md border-2 border-transparent px-3 py-2 font-sans text-sm font-semibold text-error no-underline transition-colors hover:border-error hover:bg-cream focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        >
          <UserX aria-hidden="true" className="size-4 shrink-0" />
          <span>Darme de baja</span>
        </Link>
      ) : showAdminNotice ? (
        <p className="px-1 font-sans text-xs text-ink-muted">
          Como administrador, no podés darte de baja desde la web.
        </p>
      ) : null}
    </div>
  );
}

export type ProfileWorkspaceShellProps = {
  /** Perfil ya resuelto (opcional). Si se omite, lee de `useCurrentUser()`. */
  profile?: ProfileResponse | undefined;
  children: ReactNode;
};

/**
 * Marco lateral compartido por `/perfil`, `/perfil/sesiones`, `/perfil/resenas` y `/perfil/baja`.
 * En escritorio usa `WorkspaceSidebar` colapsable; en celular ofrece un menú desplegable compacto.
 */
export function ProfileWorkspaceShell({
  profile: profileProp,
  children,
}: ProfileWorkspaceShellProps) {
  if (profileProp) {
    return <ProfileWorkspaceShellView profile={profileProp}>{children}</ProfileWorkspaceShellView>;
  }
  return <ProfileWorkspaceShellLoader>{children}</ProfileWorkspaceShellLoader>;
}

function ProfileWorkspaceShellLoader({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  if (!user.data) {
    return (
      <main className="mx-auto flex flex-1 w-full max-w-5xl flex-col gap-6 px-4 py-6 lg:px-8 lg:py-8">
        {children}
      </main>
    );
  }
  return <ProfileWorkspaceShellView profile={user.data}>{children}</ProfileWorkspaceShellView>;
}

function ProfileWorkspaceShellView({
  profile,
  children,
}: {
  profile: ProfileResponse;
  children: ReactNode;
}) {
  const { logout } = useSession();
  const logoutMutation = useMutation({ mutationFn: logout });
  const sessionRole = useSessionRole(profile);
  const pathname = usePathname() ?? routes.profile;
  const [mobileOpen, setMobileOpen] = useState(false);
  const showAdminNotice = pathname !== routes.deactivation;

  const groups = buildProfileGroups({
    role: profile.role,
    sessionRole,
    emailVerified: profile.emailVerified,
    pathname,
  });

  const handleLogout = () => logoutMutation.mutate();

  return (
    <div className="flex flex-1 flex-col bg-cream md:flex-row">
      <div className="hidden md:flex">
        <WorkspaceSidebar
          ariaLabel="Navegación de tu cuenta"
          header={
            <div className="flex items-center gap-3 rounded-md border-2 border-ink bg-cream p-3 shadow-sm">
              <UserAvatar
                name={profile.name}
                photoUrl={profile.photoUrl}
                alt=""
                size="sm"
                className="size-10 text-base"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate font-display text-sm leading-snug font-extrabold text-ink">
                  {profile.name}
                </p>
                {sessionRole && <RoleBadge role={sessionRole} className="self-start" />}
              </div>
            </div>
          }
          collapsedHeader={
            <UserAvatar
              name={profile.name}
              photoUrl={profile.photoUrl}
              alt=""
              size="sm"
              className="size-10 text-base"
            />
          }
          groups={groups}
          footer={
            <SidebarAccountActions
              role={profile.role}
              collapsed={false}
              showAdminNotice={showAdminNotice}
              isPending={logoutMutation.isPending}
              onLogout={handleLogout}
            />
          }
          collapsedFooter={
            <SidebarAccountActions
              role={profile.role}
              collapsed
              isPending={logoutMutation.isPending}
              onLogout={handleLogout}
            />
          }
        />
      </div>

      <div
        role="region"
        aria-label="Cuenta activa"
        className="no-print flex items-center justify-between gap-3 border-b-2 border-ink bg-paper px-4 py-3 shadow-sm md:hidden"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <UserAvatar
            name={profile.name}
            photoUrl={profile.photoUrl}
            alt=""
            size="sm"
            className="size-9 text-sm"
          />
          <p className="truncate font-display text-base font-extrabold text-ink">{profile.name}</p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setMobileOpen(true)}
          className="shrink-0"
        >
          <Menu aria-hidden="true" />
          <span>Menú</span>
        </Button>
      </div>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tu cuenta</DialogTitle>
            <DialogDescription className="sr-only">
              Accesos de tu perfil, seguridad y cierre de sesión.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            {groups.map((group) => (
              <nav key={group.id} aria-label={group.ariaLabel} className="flex flex-col gap-1.5">
                {group.title && (
                  <p className="px-1 font-mono text-xs font-bold tracking-wider text-ink-muted uppercase">
                    {group.title}
                  </p>
                )}
                <ul className="flex flex-col gap-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    return (
                      <li key={item.id}>
                        {item.href !== undefined ? (
                          <Link
                            href={item.href}
                            aria-current={item.current ? 'page' : undefined}
                            onClick={() => setMobileOpen(false)}
                            className={cn(
                              'flex min-h-11 items-center gap-3 rounded-md border-2 px-3 py-2 font-sans text-sm font-semibold text-ink no-underline transition-colors',
                              item.current
                                ? 'border-ink bg-orange-soft shadow-sm'
                                : 'border-transparent hover:bg-sunken',
                            )}
                          >
                            <Icon aria-hidden="true" className="size-5 shrink-0" />
                            <span>{item.label}</span>
                          </Link>
                        ) : (
                          <button
                            type="button"
                            aria-current={item.current ? 'true' : undefined}
                            onClick={() => {
                              setMobileOpen(false);
                              item.onClick();
                            }}
                            className={cn(
                              'flex min-h-11 w-full items-center gap-3 rounded-md border-2 px-3 py-2 font-sans text-sm font-semibold text-ink transition-colors',
                              item.current
                                ? 'border-ink bg-orange-soft shadow-sm'
                                : 'border-transparent hover:bg-sunken',
                            )}
                          >
                            <Icon aria-hidden="true" className="size-5 shrink-0" />
                            <span>{item.label}</span>
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ))}
            <div className="border-t-2 border-line-muted pt-3">
              <SidebarAccountActions
                role={profile.role}
                collapsed={false}
                showAdminNotice={showAdminNotice}
                isPending={logoutMutation.isPending}
                onLogout={handleLogout}
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 lg:px-8 lg:py-8">
        <FormAlert error={logoutMutation.error} />
        {children}
      </main>
    </div>
  );
}
