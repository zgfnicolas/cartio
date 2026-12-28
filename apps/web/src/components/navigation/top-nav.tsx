'use client';

import { ChevronDown, MapPin } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

import { RoleBadge } from '@/components/profile/role-badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import {
  EnsureUserLocationProvider,
  useSharedUserLocation,
} from '@/lib/merchants/user-location-context';
import type { NavigationAccount, TopNavItem } from '@/lib/navigation/destinations';
import type { SessionRole } from '@/lib/navigation/session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { AccountMenu } from './account-menu';
import { AreaSelectorDialog } from './area-selector-dialog';
import { BrandLink } from './brand-link';

export type TopNavUser = {
  name: string;
  photoUrl: string | null;
  emailVerified?: boolean | undefined;
};

export type TopNavProps = {
  items: TopNavItem[];
  account: NavigationAccount;
  /** Nombre y foto de quien ingresó; `undefined` mientras `GET /me` no llegó. */
  user: TopNavUser | undefined;
  /** `GET /me` falló: sin nombre ni foto, la cuenta queda como un enlace "Perfil" y no como esqueleto. */
  userFailed?: boolean;
  /** Rol de la sesión (#369); `undefined` mientras no se sabe. */
  sessionRole?: SessionRole | undefined;
};

function AccountSlot({
  account,
  user,
  userFailed,
  sessionRole,
}: Pick<TopNavProps, 'account' | 'user' | 'userFailed' | 'sessionRole'>) {
  if (account.kind === 'visitor') {
    const demoEnabled = isDemoModeEnabled();
    return (
      <div className="flex items-center gap-2">
        {demoEnabled && (
          <Link
            href={routes.demo}
            className="inline-flex min-h-11 items-center rounded-md px-2.5 font-sans text-sm font-semibold whitespace-nowrap text-blue underline underline-offset-4"
          >
            Probar demo
          </Link>
        )}
        <Button asChild variant="secondary">
          <Link href={account.href}>Ingresar</Link>
        </Button>
        {/* docs/design.md Principio 2: `blue` evita competir con la acción primaria `orange` de la pantalla. */}
        <Button asChild variant="blue">
          <Link href={routes.register}>Crear cuenta</Link>
        </Button>
      </div>
    );
  }
  if (account.kind === 'user' && !user && userFailed) {
    return (
      <Button asChild variant="secondary">
        <Link href={account.href} aria-current={account.current ? 'page' : undefined}>
          Perfil
        </Link>
      </Button>
    );
  }
  if (account.kind === 'checking' || !user) {
    return (
      <div aria-busy="true" className="flex items-center">
        <span className="sr-only">Cargando tu sesión…</span>
        <Skeleton className="size-8 rounded-full" />
      </div>
    );
  }
  return <AccountMenu user={user} current={account.current} sessionRole={sessionRole} />;
}

/**
 * Encabezado editorial de la app:
 * - Izquierda (celular y escritorio): logo + píldora de zona aproximada en memoria (`RNF-09`).
 * - Centro (`md+`): secciones de portada con scroll-spy (visitante) o destinos del rol (`RN-27`).
 * - Derecha (`md+`): ingreso / registro (visitante) o rol + menú de cuenta desplegable.
 */
export function TopNav(props: TopNavProps) {
  return (
    <EnsureUserLocationProvider>
      <TopNavInner {...props} />
    </EnsureUserLocationProvider>
  );
}

function TopNavInner({ items, account, user, userFailed = false, sessionRole }: TopNavProps) {
  const pathname = usePathname() ?? '';
  const { activeLocation, areaSummary } = useSharedUserLocation();
  const [areaDialogOpen, setAreaDialogOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null);

  const sectionIds = useMemo(
    () => items.map((item) => item.sectionId).filter((id): id is string => Boolean(id)),
    [items],
  );

  // Sombra dura más marcada al desplazar para separar el navbar pegajoso del contenido.
  useEffect(() => {
    const handleScroll = () => setScrolled(window.scrollY > 8);
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Scroll-spy con IntersectionObserver sobre las anclas de portada en `/` (visitantes).
  // Mantiene el conjunto de secciones visibles (limpia al volver arriba al hero) y reintenta si
  // alguna sección todavía no se montó.
  useEffect(() => {
    if (
      pathname !== '/' ||
      sectionIds.length === 0 ||
      typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const visibleIds = new Set<string>();
    const observed = new Set<Element>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const targetId = entry.target.id;
          if (!targetId) continue;
          if (entry.isIntersecting) visibleIds.add(targetId);
          else visibleIds.delete(targetId);
        }
        const firstVisible = sectionIds.find((id) => visibleIds.has(id)) ?? null;
        setActiveSectionId(firstVisible);
      },
      { rootMargin: '-40% 0px -50% 0px', threshold: 0 },
    );

    const observeAvailable = () => {
      for (const id of sectionIds) {
        const target = document.getElementById(id);
        if (target && !observed.has(target)) {
          observed.add(target);
          observer.observe(target);
        }
      }
      return observed.size === sectionIds.length;
    };

    const allFound = observeAvailable();
    let mutationObserver: MutationObserver | null = null;
    if (!allFound && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (observeAvailable()) {
          mutationObserver?.disconnect();
          mutationObserver = null;
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    return () => {
      mutationObserver?.disconnect();
      observer.disconnect();
    };
  }, [pathname, sectionIds]);

  const effectiveActiveSectionId =
    pathname === '/' && sectionIds.length > 0 ? activeSectionId : null;
  const primaryItems = items.filter((item) => item.kind !== 'operational');
  const operationalItems = items.filter((item) => item.kind === 'operational');
  const hasActiveArea = activeLocation !== null;

  const renderPrimaryItem = (item: TopNavItem) => {
    const isSectionActive =
      item.sectionId !== undefined && effectiveActiveSectionId === item.sectionId;
    const isCurrentLink = item.sectionId ? isSectionActive : item.current;
    const ariaCurrent = item.sectionId
      ? isSectionActive
        ? 'location'
        : undefined
      : item.current
        ? 'page'
        : undefined;

    const className = cn(
      'inline-flex min-h-11 items-center border-b-[3px] px-2.5 pt-[3px]',
      'font-sans text-sm font-medium whitespace-nowrap text-ink transition-colors hover:text-ink-muted',
      isCurrentLink ? 'border-orange font-bold' : 'border-transparent',
    );

    return (
      <li key={item.id} className="flex">
        {item.sectionId && pathname === '/' ? (
          <a href={`#${item.sectionId}`} aria-current={ariaCurrent} className={className}>
            {item.label}
          </a>
        ) : (
          <Link href={item.href} aria-current={ariaCurrent} className={className}>
            {item.label}
          </Link>
        )}
      </li>
    );
  };

  const renderOperationalItem = (item: TopNavItem) => {
    const Icon = item.icon;
    return (
      <li key={item.id} className="flex items-center">
        <Link
          href={item.href}
          aria-current={item.current ? 'page' : undefined}
          className={cn(
            'inline-flex min-h-11 items-center gap-1.5 rounded-md border-2 border-ink px-2.5 py-1 font-sans text-sm font-bold whitespace-nowrap text-ink transition-colors',
            item.current ? 'bg-orange-soft shadow-sm' : 'bg-sunken hover:bg-orange-soft',
          )}
        >
          {Icon && <Icon aria-hidden="true" className="size-4 shrink-0" />}
          <span>{item.label}</span>
        </Link>
      </li>
    );
  };

  return (
    <>
      <header
        className={cn(
          'sticky top-0 z-30 border-b-2 border-ink bg-cream transition-shadow',
          scrolled ? 'shadow-md' : 'shadow-sm',
        )}
      >
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 xl:h-18 xl:flex-nowrap xl:gap-4 xl:py-0">
          <div className="flex min-w-0 items-center gap-2.5 xl:order-1">
            <BrandLink />
            <button
              type="button"
              aria-haspopup="dialog"
              aria-label={`Zona de búsqueda: ${areaSummary.fullLabel}. Cambiar zona`}
              onClick={() => setAreaDialogOpen(true)}
              className={cn(
                'inline-flex min-h-11 max-w-44 min-w-0 items-center gap-1.5 rounded-md border-2 border-ink px-2.5 font-sans text-xs font-semibold text-ink shadow-sm transition-colors sm:max-w-60 sm:text-sm',
                hasActiveArea ? 'bg-orange-soft hover:bg-sunken' : 'bg-paper hover:bg-sunken',
              )}
            >
              <MapPin
                aria-hidden="true"
                className={cn('size-4 shrink-0', hasActiveArea ? 'text-ink' : 'text-orange')}
              />
              <span className="truncate">{areaSummary.fullLabel}</span>
              <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-ink-muted" />
            </button>
          </div>

          <nav
            aria-label="Principal"
            className="order-3 hidden w-full border-t border-line-muted pt-1.5 md:flex md:justify-center xl:order-2 xl:w-auto xl:flex-1 xl:border-t-0 xl:pt-0"
          >
            <ul className="flex flex-wrap items-stretch justify-center gap-1.5 xl:flex-nowrap">
              {primaryItems.map(renderPrimaryItem)}
              {operationalItems.length > 0 && (
                <li aria-hidden="true" className="mx-1 my-2 hidden w-0.5 bg-line-muted sm:block" />
              )}
              {operationalItems.map(renderOperationalItem)}
            </ul>
          </nav>

          <div className="ml-auto hidden min-w-0 items-center gap-2 md:flex xl:order-3">
            {account.kind === 'user' && user && sessionRole && <RoleBadge role={sessionRole} />}
            <AccountSlot
              account={account}
              user={user}
              userFailed={userFailed}
              sessionRole={sessionRole}
            />
          </div>
        </div>
      </header>

      <AreaSelectorDialog open={areaDialogOpen} onOpenChange={setAreaDialogOpen} />
    </>
  );
}
