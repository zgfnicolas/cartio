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
 * 250 px con el actual en `orange-soft`, borde y sombra. En el celular lo reemplaza la barra inferior del
 * panel.
 */
export function SideNav({ title, subtitle, items, footer }: SideNavProps) {
  return (
    <aside className="sticky top-0 flex h-dvh w-62.5 shrink-0 flex-col gap-5 overflow-y-auto border-r-2 border-ink bg-paper p-4">
      <BrandLink />
      <div className="flex flex-col gap-0.5 rounded-md border-2 border-ink/15 bg-sunken p-3">
        {subtitle !== undefined && (
          <p className="truncate font-display text-sm font-bold text-ink">{subtitle}</p>
        )}
        <p className="font-mono text-xs font-medium text-ink-muted">{title}</p>
      </div>
      <nav aria-label={title}>
        <ul className="flex flex-col gap-1.5">
          {items.map(({ id, href, label, icon: Icon, current }) => (
            <li key={id}>
              <Link
                href={href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-md border-2 px-3 py-2 font-sans text-sm font-semibold text-ink transition-colors',
                  current
                    ? 'border-ink bg-orange-soft shadow-sm'
                    : 'border-transparent hover:bg-sunken',
                )}
              >
                <Icon aria-hidden="true" className="size-5 shrink-0" />
                {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {footer !== undefined && (
        <div className="mt-auto flex flex-col gap-2 border-t-2 border-line-muted pt-4">
          {footer}
        </div>
      )}
    </aside>
  );
}
