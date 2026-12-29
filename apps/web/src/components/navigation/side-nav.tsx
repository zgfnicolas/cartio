import Link from 'next/link';
import type { ReactNode } from 'react';

import type { NavigationItem } from '@/lib/navigation/destinations';
import { cn } from '@/lib/utils';

export type SideNavProps = {
  /** "Panel del dueño" o "Administración": nombra la navegación. */
  title: string;
  /** Encabezado personalizado (por ejemplo logo y nombre del comercio). */
  header?: ReactNode;
  /** Subtítulo opcional si no se pasa `header` (por ejemplo "<nombre>" en admin). */
  subtitle?: string;
  items: NavigationItem[];
  /** Al pie: "Abrir Modo caja", accesos de salida o la aclaración del administrador. */
  footer?: ReactNode;
};

/**
 * Panel lateral del dueño y del administrador (docs/screens.md › Navegación): columna `paper` de
 * 256 px fija debajo de `TopNav` con el destino actual en `orange-soft`, borde y sombra.
 * En el celular lo reemplaza la barra inferior del panel.
 */
export function SideNav({ title, header, subtitle, items, footer }: SideNavProps) {
  return (
    <aside className="no-print sticky top-(--top-nav-height) flex h-[calc(100dvh-var(--top-nav-height))] w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r-2 border-ink bg-paper p-4">
      {header !== undefined ? (
        header
      ) : (
        <div className="flex flex-col gap-0.5 rounded-md border-2 border-line-muted bg-sunken p-3">
          {subtitle !== undefined && (
            <p className="truncate font-display text-sm font-bold text-ink">{subtitle}</p>
          )}
          <p className="font-mono text-xs font-medium text-ink-muted">{title}</p>
        </div>
      )}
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
