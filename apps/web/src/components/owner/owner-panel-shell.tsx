'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

import { SideNav } from '@/components/navigation/side-nav';
import { Button } from '@/components/ui/button';
import { ownerPanelDestinations, panelItems } from '@/lib/navigation/destinations';
import { cashierPath, routes } from '@/lib/routes';

import { OwnerAccess } from './owner-access';

/**
 * Panel del dueño de un comercio (docs/screens.md › Navegación): el panel lateral y la pantalla.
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

        return (
          <div className="flex min-h-dvh flex-col lg:flex-row">
            <SideNav
              title="Panel del dueño"
              subtitle={merchant.name}
              items={panelItems(ownerPanelDestinations(merchantId), pathname)}
              footer={
                <>
                  <Button asChild variant="secondary">
                    <Link href={cashierPath(merchantId)}>Abrir Modo caja</Link>
                  </Button>
                  <Link href={routes.ownerPanel} className="flex min-h-11 items-center">
                    Cambiar de comercio
                  </Link>
                  <Link href={routes.profile} className="flex min-h-11 items-center">
                    Volver a mi perfil
                  </Link>
                </>
              }
            />
            <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 py-6 lg:px-8 lg:py-7">
              {children}
            </main>
          </div>
        );
      }}
    </OwnerAccess>
  );
}
