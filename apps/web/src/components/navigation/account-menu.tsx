'use client';

import type { ProfileResponse } from '@cartio/shared';
import { ChevronDown, LogOut } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import { RoleBadge } from '@/components/profile/role-badge';
import { UserAvatar } from '@/components/profile/user-avatar';
import { ApiError } from '@/lib/api/api-error';
import { useOptionalSession } from '@/lib/auth/session-provider';
import { accountAccessItemsFor, type AccountAccessItem } from '@/lib/navigation/destinations';
import type { SessionRole } from '@/lib/navigation/session-role';
import { cn } from '@/lib/utils';

export type AccountMenuUser = {
  name: string;
  photoUrl: string | null;
  emailVerified?: boolean | undefined;
  role?: ProfileResponse['role'] | undefined;
};

export type AccountMenuProps = {
  user: AccountMenuUser;
  current: boolean;
  sessionRole?: SessionRole | undefined;
};

/**
 * Menú desplegable de cuenta (disclosure semántico sin `role="menu"` ni `aria-haspopup="menu"`,
 * siguiendo `modern-web-guidance` › `navbar` / `viewport-aware-dropdowns`).
 * Usa `accountAccessItemsFor` como única fuente compartida con `/perfil` (`RN-22`, `RN-27`).
 */
export function AccountMenu({ user, current, sessionRole }: AccountMenuProps) {
  const session = useOptionalSession();
  const pathname = usePathname() ?? '';
  const [openPath, setOpenPath] = useState<string | null>(null);
  const open = openPath === pathname;
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const panelId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenPath(null);
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpenPath(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenPath(null);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const getFocusableItems = (): HTMLElement[] => {
    if (!panelRef.current) return [];
    return Array.from(
      panelRef.current.querySelectorAll<HTMLElement>('[data-account-menu-item]:not(:disabled)'),
    );
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpenPath(pathname);
      requestAnimationFrame(() => getFocusableItems()[0]?.focus());
    }
  };

  const handlePanelKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const focusables = getFocusableItems();
    if (focusables.length === 0) return;
    const activeIndex = focusables.indexOf(document.activeElement as HTMLElement);
    event.preventDefault();
    const delta = event.key === 'ArrowDown' ? 1 : -1;
    const nextIndex =
      activeIndex === -1 ? 0 : (activeIndex + delta + focusables.length) % focusables.length;
    focusables[nextIndex]?.focus();
  };

  const handleLogout = async () => {
    if (!session || loggingOut) return;
    setLogoutError(null);
    setLoggingOut(true);
    try {
      await session.logout();
      setOpenPath(null);
    } catch (error) {
      setLogoutError(
        error instanceof ApiError
          ? error.message
          : 'No pudimos cerrar tu sesión. Probá de nuevo en un momento.',
      );
    } finally {
      setLoggingOut(false);
    }
  };

  const close = () => setOpenPath(null);
  const effectiveSessionRole =
    !user.emailVerified && (sessionRole === 'owner' || sessionRole === 'staff')
      ? 'customer'
      : sessionRole;
  const items = accountAccessItemsFor({
    role: user.role,
    sessionRole,
    emailVerified: user.emailVerified === true,
    pathname,
    includeProfileLink: true,
  });
  const generalItems = items.filter((item) => item.section === 'general');
  const operationalItems = items.filter((item) => item.section === 'operational');
  const securityItems = items.filter((item) => item.section === 'security');

  const itemClass =
    'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left font-sans text-sm font-semibold text-ink no-underline transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

  const renderLink = (item: AccountAccessItem) => {
    const Icon = item.icon;
    return (
      <Link
        key={item.id}
        data-account-menu-item=""
        href={item.href}
        aria-current={item.current ? 'page' : undefined}
        onClick={close}
        className={itemClass}
      >
        <Icon aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
        <span>{item.label}</span>
      </Link>
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpenPath((prev) => (prev === pathname ? null : pathname))}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'inline-flex min-h-11 max-w-52 min-w-0 items-center gap-2 rounded-md border-2 border-ink px-2.5',
          'font-sans text-sm font-semibold text-ink transition-colors',
          current ? 'bg-blue-soft shadow-sm' : 'bg-paper hover:bg-sunken',
        )}
      >
        <UserAvatar name={user.name} photoUrl={user.photoUrl} alt="" size="sm" />
        {/* El nombre accesible incluye el texto visible (WCAG 2.5.3): la inicial del avatar es decorativa. */}
        <span className="truncate">
          <span className="sr-only">Cuenta de</span> {user.name}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 shrink-0 transition-transform duration-150', open && 'rotate-180')}
        />
      </button>

      {open && (
        <div
          id={panelId}
          ref={panelRef}
          onKeyDown={handlePanelKeyDown}
          className="absolute top-[calc(100%+0.5rem)] right-0 z-40 flex min-w-60 flex-col gap-0.5 rounded-md border-2 border-ink bg-paper p-2 text-ink shadow-md"
        >
          <div className="flex flex-col items-start gap-1 border-b border-line-muted px-3 pb-2.5">
            <p className="w-full truncate font-display text-sm font-extrabold text-ink">
              {user.name}
            </p>
            {effectiveSessionRole && <RoleBadge role={effectiveSessionRole} onClick={close} />}
          </div>

          {generalItems.map(renderLink)}

          {operationalItems.length > 0 && (
            <div className="my-1 border-t border-line-muted pt-1">
              {operationalItems.map(renderLink)}
            </div>
          )}

          {securityItems.length > 0 && (
            <div className="my-1 border-t border-line-muted pt-1">
              {securityItems.map(renderLink)}
            </div>
          )}

          {session && (
            <div className="mt-1 border-t border-line-muted pt-1">
              {logoutError && (
                <p role="alert" className="px-3 py-1 text-xs font-medium text-error">
                  {logoutError}
                </p>
              )}
              <button
                data-account-menu-item=""
                type="button"
                disabled={loggingOut}
                onClick={() => void handleLogout()}
                className="flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left font-sans text-sm font-semibold text-error transition-colors hover:bg-orange-soft disabled:opacity-60"
              >
                <LogOut aria-hidden="true" className="size-4 shrink-0" />
                <span>{loggingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
