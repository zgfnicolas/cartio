'use client';

import { ArrowLeftRight, Ellipsis, ExternalLink, QrCode, UserRound } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { BottomNav } from '@/components/navigation/bottom-nav';
import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetContent,
  BottomSheetHeader,
  BottomSheetTitle,
  BottomSheetTrigger,
} from '@/components/ui/bottom-sheet';
import type { NavigationItem } from '@/lib/navigation/destinations';
import { cashierPath, merchantPath, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

/**
 * Barra inferior del panel en el celular: Menú · Sellos · Caja · Más. El tablero
 * `07-menu-editor-mobile` dibuja además "Empleados", que con cinco lugares quedaba apretado y se
 * recortaba en pantallas angostas (#258). "Más" no está diseñado: abre el resto de los destinos del panel.
 */
export function OwnerBottomNav({
  merchantId,
  slug,
  items,
}: {
  merchantId: string;
  slug?: string | undefined;
  items: NavigationItem[];
}) {
  const [open, setOpen] = useState(false);
  const find = (id: string) => items.find((item) => item.id === id);
  const menu = find('owner-menu');
  const program = find('owner-program');
  const rest = items.filter((item) => ![menu, program].includes(item));
  const bar = [
    menu,
    program && { ...program, label: 'Sellos' },
    { id: 'owner-cashier', label: 'Caja', href: cashierPath(merchantId), icon: QrCode },
  ].flatMap((item) => (item ? [{ current: false, ...item }] : []));
  const exits = [
    ...(slug
      ? [
          {
            id: 'public-profile',
            label: 'Ver ficha pública',
            href: merchantPath(slug),
            icon: ExternalLink,
          },
        ]
      : []),
    {
      id: 'switch-merchant',
      label: 'Cambiar de comercio',
      href: routes.ownerPanel,
      icon: ArrowLeftRight,
    },
    { id: 'profile', label: 'Volver a mi perfil', href: routes.profile, icon: UserRound },
  ];

  return (
    <BottomSheet open={open} onOpenChange={setOpen}>
      <BottomNav items={bar}>
        <BottomSheetTrigger
          className={cn(
            'flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-md text-ink',
            'font-sans text-[11px] leading-tight font-semibold',
            rest.some((item) => item.current) && 'bg-blue-soft',
          )}
        >
          <Ellipsis aria-hidden="true" className="size-6" />
          <span className="max-w-full truncate">Más</span>
        </BottomSheetTrigger>
      </BottomNav>
      <BottomSheetContent aria-describedby={undefined}>
        <BottomSheetHeader>
          <BottomSheetTitle>Más del panel</BottomSheetTitle>
        </BottomSheetHeader>
        <BottomSheetBody>
          <ul className="flex flex-col gap-2">
            {rest.map(({ id, href, label, icon: Icon, current }) => (
              <li key={id}>
                <Link
                  href={href}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'flex min-h-11 items-center gap-3 rounded-md px-3 font-semibold',
                    current && 'bg-blue-soft',
                  )}
                  onClick={() => setOpen(false)}
                >
                  <Icon aria-hidden="true" className="size-6 shrink-0" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="mt-2 flex flex-col gap-2 border-t-2 border-line-muted pt-2">
            {exits.map(({ id, href, label, icon: Icon }) => (
              <li key={id}>
                <Link
                  href={href}
                  className="flex min-h-11 items-center gap-3 rounded-md border-2 border-line-muted bg-cream px-3 font-sans text-sm font-semibold text-ink no-underline transition-colors hover:border-ink hover:bg-sunken"
                  onClick={() => setOpen(false)}
                >
                  <Icon aria-hidden="true" className="size-5 shrink-0 text-ink-muted" />
                  <span>{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </BottomSheetBody>
      </BottomSheetContent>
    </BottomSheet>
  );
}
