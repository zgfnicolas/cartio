'use client';

import { Store, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

const CATALOGS = [
  { href: routes.merchants, label: 'Comercios', Icon: Store },
  { href: routes.menuItems, label: 'Platos', Icon: UtensilsCrossed },
] as const;

/** Paso de un catálogo al otro: la barra de navegación solo tiene "Comercios". */
export function CatalogSwitch() {
  const pathname = usePathname();
  return (
    <nav aria-label="Catálogos">
      <ul className="flex w-full rounded-md border-2 border-ink bg-paper sm:w-80">
        {CATALOGS.map(({ href, label, Icon }, index) => (
          <li key={href} className="flex flex-1">
            <Link
              href={href}
              aria-current={pathname === href ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-11 flex-1 items-center justify-center gap-2 px-3 font-sans text-sm font-semibold focus-visible:relative focus-visible:z-10',
                index === 0 ? 'rounded-l-[10px]' : 'rounded-r-[10px] border-l-2 border-ink',
                pathname === href ? 'bg-ink text-paper' : 'text-ink hover:bg-sunken',
              )}
            >
              <Icon aria-hidden="true" className="size-4 shrink-0" />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
