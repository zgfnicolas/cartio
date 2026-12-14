import { FileText, Settings, Stamp, Store } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BottomNav, bottomNavOffsetClass } from '@/components/navigation/bottom-nav';
import { SideNav } from '@/components/navigation/side-nav';
import { ownerPanelPath, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

const sections = [
  ['profile', 'Perfil y horarios', Settings],
  ['menu', 'Menú', FileText],
  ['program', 'Programa de sellos', Stamp],
] as const;

export function OwnerPanelLayout({
  merchantId,
  name,
  section,
  children,
}: {
  merchantId: string;
  name: string;
  section: (typeof sections)[number][0];
  children: ReactNode;
}) {
  const items = sections.map(([id, label, icon]) => ({
    id,
    label,
    icon,
    href: ownerPanelPath(merchantId, id),
    current: section === id,
  }));
  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 pt-4 sm:px-6 md:flex-row md:py-6',
        bottomNavOffsetClass,
      )}
    >
      <div className="hidden shrink-0 md:flex">
        <SideNav
          title="Panel del dueño"
          subtitle={name}
          items={[
            ...items,
            {
              id: 'switch-merchant',
              label: 'Cambiar de comercio',
              icon: Store,
              href: routes.ownerPanel,
              current: false,
            },
          ]}
          footer={
            <div className="flex flex-col gap-3">
              <Link href={routes.profile}>Volver a mi perfil</Link>
              <Link href={routes.cashier}>Abrir Modo caja</Link>
            </div>
          }
        />
      </div>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink pb-3 md:hidden">
        <p className="font-display text-xl font-bold">{name}</p>
        <Link className="underline" href={routes.ownerPanel}>
          Cambiar de comercio
        </Link>
        <Link className="underline" href={routes.cashier}>
          Abrir Modo caja
        </Link>
      </header>
      {children}
      <BottomNav
        items={items.map((item) => ({
          ...item,
          label: item.id === 'program' ? 'Sellos' : item.label,
        }))}
        account={{ kind: 'user', href: routes.profile, current: false }}
      />
    </div>
  );
}
