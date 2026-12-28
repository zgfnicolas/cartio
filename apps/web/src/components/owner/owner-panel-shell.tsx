'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { bottomNavOffsetClass } from '@/components/navigation/bottom-nav';
import { SideNav } from '@/components/navigation/side-nav';
import { Button } from '@/components/ui/button';
import { ownerPanelDestinations, panelItems } from '@/lib/navigation/destinations';
import { cashierPath, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { OwnerAccess } from './owner-access';
import { OwnerBottomNav } from './owner-bottom-nav';

/**
 * Panel del dueño de un comercio (docs/screens.md › Navegación): el panel lateral (en el celular, la
 * barra inferior) y la pantalla.
 * Quien no es dueño del comercio de la URL, o si está desactivado (RN-24), no ve ninguno de los dos.
 */
export function OwnerPanelShell({
  merchantId,
  children,
}: {
  merchantId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();

  return (
    <OwnerAccess>
      {(owned) => {
        const merchant = owned.find((item) => item.merchantId === merchantId.toLowerCase());
        if (!merchant?.active)
          return (
            <main className="flex flex-col items-start gap-3 p-6">
              <p>
                {merchant ? 'Este comercio está desactivado.' : 'No tenés acceso a este comercio.'}
              </p>
              <Link href={routes.ownerPanel}>Ver mis comercios</Link>
            </main>
          );

        const items = panelItems(ownerPanelDestinations(merchantId), pathname);

        return (
          <div className={cn('flex min-h-dvh flex-col md:flex-row', bottomNavOffsetClass)}>
            <div className="hidden md:flex">
              <SideNav
                title="Panel del dueño"
                subtitle={merchant.name}
                items={items}
                footer={
                  <>
                    <Button asChild variant="secondary">
                      <Link href={cashierPath(merchantId)}>Abrir Modo caja</Link>
                    </Button>
                    <Link
                      href={routes.ownerPanel}
                      className="flex min-h-11 items-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
                    >
                      Cambiar de comercio
                    </Link>
                    <Link
                      href={routes.profile}
                      className="flex min-h-11 items-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
                    >
                      Volver a mi perfil
                    </Link>
                  </>
                }
              />
            </div>
            <header className="no-print border-b-2 border-ink bg-paper px-4 py-3 shadow-sm md:hidden">
              <p className="font-display text-xl font-extrabold text-ink">{merchant.name}</p>
              <p className="font-mono text-xs text-ink-muted">Panel del dueño</p>
            </header>
            <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-7">
              {children}
            </main>
            <OwnerBottomNav merchantId={merchantId} items={items} />
          </div>
        );
      }}
    </OwnerAccess>
  );
}
