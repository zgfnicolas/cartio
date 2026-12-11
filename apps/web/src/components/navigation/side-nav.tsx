import Link from 'next/link';
import type { ReactNode } from 'react';

import type { NavigationItem } from '@/lib/navigation/destinations';
import { cn } from '@/lib/utils';

import { BrandLink } from './brand-link';

export type SideNavProps = {
  /** "Panel del dueño" o "Administración": también nombra la navegación. */
  title: string;
  /** El comercio del dueño o "<nombre> · admin". */
  subtitle?: string;
  items: NavigationItem[];
  /** Al pie: "Abrir Modo caja" o la aclaración del administrador. */
  footer?: ReactNode;
};

/**
 * Panel lateral del dueño y del administrador (docs/screens.md › Navegación): columna `paper` de
 * 250 px con el actual en `orange-soft`, borde y sombra. Todavía no lo monta ninguna ruta: lo hacen
 * los tickets del panel y de administración (plan #186, decisión 4).
 */
export function SideNav({ title, subtitle, items, footer }: SideNavProps) {
  return (
    <aside className="flex w-62.5 shrink-0 flex-col gap-6 border-r-2 border-ink bg-paper p-4">
      <BrandLink />
      <div className="flex flex-col gap-1">
        {subtitle !== undefined && <p className="font-sans font-semibold">{subtitle}</p>}
        <p className="text-sm text-ink-muted">{title}</p>
      </div>
      <nav aria-label={title}>
        <ul className="flex flex-col gap-2">
          {items.map(({ id, href, label, icon: Icon, current }) => (
            <li key={id}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-md border-2 px-3 py-2 text-base text-ink',
                  current ? 'border-ink bg-orange-soft shadow-sm' : 'border-transparent',
                )}
              >
                <Icon aria-hidden="true" className="size-6 shrink-0" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {footer !== undefined && <div className="mt-auto">{footer}</div>}
    </aside>
  );
}
