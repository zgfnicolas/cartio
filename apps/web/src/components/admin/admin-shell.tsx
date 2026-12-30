'use client';

import { UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { SideNav } from '@/components/navigation/side-nav';
import { initialOf } from '@/components/profile/user-avatar';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Skeleton } from '@/components/ui/skeleton';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { adminPanelDestinations, panelItems } from '@/lib/navigation/destinations';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export function AdminShell({ children }: { children: ReactNode }) {
  const user = useCurrentUser();
  const pathname = usePathname();

  if (user.isError)
    return (
      <main role="alert" className="mx-auto max-w-2xl p-6">
        <Banner tone="error" title="No pudimos cargar tu sesión." announce={false} />
      </main>
    );
  if (!user.data)
    return (
      <main role="status" aria-busy="true" className="mx-auto max-w-4xl p-6">
        <span className="sr-only">Cargando…</span>
        <Skeleton className="h-12 w-48" />
        <Skeleton className="mt-4 h-64 w-full" />
      </main>
    );
  if (user.data.role !== 'admin')
    return (
      <main className="mx-auto max-w-2xl p-6">
        <Banner tone="warning" title="No tenés acceso a la administración." announce={false} />
      </main>
    );

  const items = panelItems(adminPanelDestinations, pathname);
  const initial = initialOf(user.data.name) || 'A';

  return (
    <div className="flex flex-1 flex-col bg-cream md:flex-row">
      <div className="hidden md:flex">
        <SideNav
          title="Administración"
          collapsible
          header={
            <div className="flex items-center gap-3 rounded-md border-2 border-ink bg-cream p-3 shadow-sm">
              <span
                aria-hidden="true"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-ink font-display text-base font-extrabold text-cream"
              >
                {initial}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <p className="truncate font-display text-sm leading-snug font-extrabold text-ink">
                  {user.data.name}
                </p>
                <Badge className="self-start">Admin</Badge>
              </div>
            </div>
          }
          collapsedHeader={
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-ink font-display text-base font-extrabold text-cream"
            >
              {initial}
            </span>
          }
          items={items}
          footer={
            <Link
              href={routes.profile}
              className="flex min-h-11 items-center gap-2.5 rounded-md border-2 border-line-muted bg-cream px-3 py-2 font-sans text-sm font-semibold text-ink no-underline transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              <UserRound aria-hidden="true" className="size-4 shrink-0 text-ink-muted" />
              <span>Volver a mi perfil</span>
            </Link>
          }
          collapsedFooter={
            <Link
              href={routes.profile}
              aria-label="Volver a mi perfil"
              title="Volver a mi perfil"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-ink transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            >
              <UserRound aria-hidden="true" className="size-5" />
            </Link>
          }
        />
      </div>
      <nav
        aria-label="Administración"
        className="flex flex-wrap gap-2 border-b-2 border-ink bg-paper px-4 py-3 shadow-sm md:hidden"
      >
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={item.current ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 items-center gap-2 rounded-md border-2 px-3.5 font-sans text-sm font-semibold text-ink transition-colors',
                item.current
                  ? 'border-ink bg-orange-soft shadow-sm'
                  : 'border-line-muted bg-paper hover:border-ink hover:bg-sunken',
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-7">
        {children}
      </main>
    </div>
  );
}
