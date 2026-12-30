import type { ReactNode } from 'react';

import type { NavigationItem } from '@/lib/navigation/destinations';

import { WorkspaceSidebar } from './workspace-sidebar';

export type SideNavProps = {
  /** "Panel del dueño" o "Administración": nombra la navegación. */
  title: string;
  /** Título visible de la sección principal; sin `header`, comparte fila con el toggle ghost. */
  sectionTitle?: string;
  /** Encabezado personalizado (por ejemplo logo y nombre del comercio). */
  header?: ReactNode;
  /** Encabezado compacto cuando el sidebar está contraído. */
  collapsedHeader?: ReactNode;
  /** Subtítulo de respaldo opcional cuando no se pasa `header` (sin consumidores en producción). */
  subtitle?: string;
  items: NavigationItem[];
  /** Al pie: "Abrir Modo caja", accesos de salida o la aclaración del administrador. */
  footer?: ReactNode;
  /** Acciones compactas de solo íconos al pie cuando está contraído. */
  collapsedFooter?: ReactNode;
  /** Habilita el botón de contraer/expandir en WorkspaceSidebar. */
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
  sectionTitle,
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
      ariaLabel={`Barra lateral de ${title}`}
      collapsible={collapsible}
      storageKey={storageKey}
      header={
        header !== undefined ? (
          header
        ) : subtitle !== undefined ? (
          <div className="flex flex-col gap-0.5 rounded-md border-2 border-line-muted bg-sunken p-3">
            <p className="truncate font-display text-sm font-bold text-ink">{subtitle}</p>
            <p className="font-mono text-xs font-medium text-ink-muted">{title}</p>
          </div>
        ) : undefined
      }
      collapsedHeader={collapsedHeader}
      groups={[
        {
          id: 'main',
          ariaLabel: title,
          title: sectionTitle,
          items,
        },
      ]}
      footer={footer}
      collapsedFooter={collapsedFooter}
    />
  );
}
