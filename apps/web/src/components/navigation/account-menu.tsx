'use client';

import {
  ChevronDown,
  Flag,
  Heart,
  LogOut,
  MessageSquareText,
  MonitorSmartphone,
  QrCode,
  ScanLine,
  Store,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';

import { UserAvatar } from '@/components/profile/user-avatar';
import { ApiError } from '@/lib/api/api-error';
import { useOptionalSession } from '@/lib/auth/session-provider';
import type { SessionRole } from '@/lib/navigation/session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type AccountMenuUser = {
  name: string;
  photoUrl: string | null;
  emailVerified?: boolean | undefined;
};

export type AccountMenuProps = {
  user: AccountMenuUser;
  current: boolean;
  sessionRole?: SessionRole | undefined;
};

/**
 * Menú desplegable de cuenta (disclosure semántico sin `role="menu"` ni `aria-haspopup="menu"`,
 * siguiendo `modern-web-guidance` › `navbar` / `viewport-aware-dropdowns`).
 * Falla cerrado ante roles desconocidos o `admin` (RN-27) y oculta `Mis reseñas` sin email verificado (RN-22).
 */
export function AccountMenu({ user, current, sessionRole }: AccountMenuProps) {
  const session = useOptionalSession();
  const pathname = usePathname() ?? '';
  const [open, setOpen] = useState(false);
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
        setOpen(false);
      }
    };
    const handleFocusIn = (event: FocusEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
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
      panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not(:disabled)'),
    );
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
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
      setOpen(false);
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

  const close = () => setOpen(false);
  // RN-27: lista blanca explícita; si `sessionRole` es `undefined` o `'admin'`, no se muestran destinos de cliente.
  const isAdmin = sessionRole === 'admin';
  const canUseCustomerLinks =
    sessionRole === 'customer' || sessionRole === 'owner' || sessionRole === 'staff';
  // RN-22: `Mis reseñas` exige email verificado (igual que `profile-screen.tsx`).
  const canSeeMyReviews = canUseCustomerLinks && user.emailVerified === true;

  const itemClass =
    'flex min-h-11 w-full items-center gap-2.5 rounded-sm px-3 py-2 text-left font-sans text-sm font-semibold text-ink no-underline transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Cuenta de ${user.name}`}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={handleTriggerKeyDown}
        className={cn(
          'inline-flex min-h-11 max-w-52 min-w-0 items-center gap-2 rounded-md border-2 border-ink px-2.5',
          'font-sans text-sm font-semibold text-ink transition-colors',
          current ? 'bg-blue-soft shadow-sm' : 'bg-paper hover:bg-sunken',
        )}
      >
        <UserAvatar name={user.name} photoUrl={user.photoUrl} alt="" size="sm" />
        <span className="truncate">{user.name}</span>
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
          <div className="border-b border-line-muted px-3 pb-2">
            <p className="truncate font-display text-sm font-extrabold text-ink">{user.name}</p>
          </div>

          <Link
            href={routes.profile}
            aria-current={pathname === routes.profile ? 'page' : undefined}
            onClick={close}
            className={itemClass}
          >
            <UserRound aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            <span>Mi perfil</span>
          </Link>

          {canUseCustomerLinks && (
            <>
              {canSeeMyReviews && (
                <Link
                  href={routes.myReviews}
                  aria-current={pathname === routes.myReviews ? 'page' : undefined}
                  onClick={close}
                  className={itemClass}
                >
                  <MessageSquareText
                    aria-hidden="true"
                    className="size-4 shrink-0 text-ink-muted"
                  />
                  <span>Mis reseñas</span>
                </Link>
              )}
              {/* docs/roles.md: favoritos se permiten aunque el email no esté verificado. */}
              <Link
                href={routes.favorites}
                aria-current={pathname === routes.favorites ? 'page' : undefined}
                onClick={close}
                className={itemClass}
              >
                <Heart aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span>Favoritos</span>
              </Link>
              {/* RN-22: `/escanear` explica en pantalla que falta verificar el email. */}
              <Link
                href={routes.scan}
                aria-current={pathname === routes.scan ? 'page' : undefined}
                onClick={close}
                className={itemClass}
              >
                <ScanLine aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                <span>Escanear QR</span>
              </Link>
            </>
          )}

          <Link
            href={routes.sessions}
            aria-current={pathname === routes.sessions ? 'page' : undefined}
            onClick={close}
            className={itemClass}
          >
            <MonitorSmartphone aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
            <span>Sesiones</span>
          </Link>

          {(sessionRole === 'owner' || sessionRole === 'staff' || isAdmin) && (
            <div className="my-1 border-t border-line-muted pt-1">
              {sessionRole === 'owner' && (
                <>
                  <Link href={routes.ownerPanel} onClick={close} className={itemClass}>
                    <Store aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span>Panel del dueño</span>
                  </Link>
                  <Link href={routes.cashier} onClick={close} className={itemClass}>
                    <QrCode aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span>Modo caja</span>
                  </Link>
                </>
              )}
              {sessionRole === 'staff' && (
                <Link href={routes.cashier} onClick={close} className={itemClass}>
                  <QrCode aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                  <span>Modo caja</span>
                </Link>
              )}
              {isAdmin && (
                <>
                  <Link href={routes.adminMerchants} onClick={close} className={itemClass}>
                    <Store aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span>Panel comercios</span>
                  </Link>
                  <Link href={routes.adminFlags} onClick={close} className={itemClass}>
                    <Flag aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
                    <span>Denuncias</span>
                  </Link>
                </>
              )}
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
