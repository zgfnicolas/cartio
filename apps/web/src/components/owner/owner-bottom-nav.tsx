'use client';

import { Ellipsis, QrCode } from 'lucide-react';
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
import { cashierPath, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

/**
 * Barra inferior del panel en el celular (`07-menu-editor-mobile`): Menú · Sellos · Caja ·
 * Empleados · Más. "Más" no está diseñado: abre el resto de los destinos del panel.
 */
export function OwnerBottomNav({
  merchantId,
  items,
}: {
  merchantId: string;
  items: NavigationItem[];
}) {
  const [open, setOpen] = useState(false);
  const find = (id: string) => items.find((item) => item.id === id);
  const menu = find('owner-menu');
  const program = find('owner-program');
  const staff = find('owner-staff');
  const rest = items.filter((item) => ![menu, program, staff].includes(item));
  const bar = [
    menu,
    program && { ...program, label: 'Sellos' },
    { id: 'owner-cashier', label: 'Caja', href: cashierPath(merchantId), icon: QrCode },
    staff,
  ].flatMap((item) => (item ? [{ current: false, ...item }] : []));
  const links = [
    ...rest,
    { id: 'switch-merchant', label: 'Cambiar de comercio', href: routes.ownerPanel },
    { id: 'profile', label: 'Volver a mi perfil', href: routes.profile },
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
          Más
        </BottomSheetTrigger>
      </BottomNav>
      <BottomSheetContent aria-describedby={undefined}>
        <BottomSheetHeader>
          <BottomSheetTitle>Más del panel</BottomSheetTitle>
        </BottomSheetHeader>
        <BottomSheetBody>
          <ul className="flex flex-col gap-2">
            {links.map((link) => (
              <li key={link.id}>
                <Link
                  href={link.href}
                  aria-current={'current' in link && link.current ? 'page' : undefined}
                  className="flex min-h-11 items-center font-semibold"
                  onClick={() => setOpen(false)}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </BottomSheetBody>
      </BottomSheetContent>
    </BottomSheet>
  );
}
