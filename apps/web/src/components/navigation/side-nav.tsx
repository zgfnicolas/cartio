import type { ReactNode } from 'react';

import type { NavigationItem } from '@/lib/navigation/destinations';

import { WorkspaceSidebar } from './workspace-sidebar';

export type SideNavProps = {
  /** "Panel del dueño" o "Administración": nombra la navegación. */
  title: string;
  /** Encabezado personalizado (por ejemplo logo y nombre del comercio). */
  header?: ReactNode;
  /** Encabezado compacto cuando el sidebar está contraído. */
  collapsedHeader?: ReactNode;
  /** Subtítulo opcional si no se pasa `header` (por ejemplo "<nombre>" en admin). */
  subtitle?: string;
  items: NavigationItem[];
  /** Al pie: "Abrir Modo caja", accesos de salida o la aclaración del administrador. */
  footer?: ReactNode;
  /** Acciones compactas de solo íconos al pie cuando está contraído. */
  collapsedFooter?: ReactNode;
  /** Habilita el botón de contraer/expandir (apagado en `OwnerPanelShell` hasta el Ticket 2). */
  collapsible?: boolean;
  storageKey?: string;
};

/**
 * Panel lateral del dueño y del administrador (docs/screens.md › Navegación): delega en
 * `WorkspaceSidebar` para compartir el encuadre sticky y el botón de contraer a solo íconos.
 * En el celular lo reemplaza la barra inferior del panel o la navegación en chips.
 */
export function SideNav({
  title,
  header,
  collapsedHeader,
  subtitle,
  items,
  footer,
  collapsedFooter,
  collapsible = false,
  storageKey,
}: SideNavProps) {
  return (
    <WorkspaceSidebar
      ariaLabel={title}
      collapsible={collapsible}
      storageKey={storageKey}
      header={
        header !== undefined ? (
          header
        ) : (
          <div className="flex flex-col gap-0.5 rounded-md border-2 border-line-muted bg-sunken p-3">
            {subtitle !== undefined && (
              <p className="truncate font-display text-sm font-bold text-ink">{subtitle}</p>
            )}
            <p className="font-mono text-xs font-medium text-ink-muted">{title}</p>
          </div>
        )
      }
      collapsedHeader={collapsedHeader}
      groups={[
        {
          id: 'main',
          ariaLabel: title,
          items,
        },
      ]}
      footer={footer}
      collapsedFooter={collapsedFooter}
    />
  );
}
