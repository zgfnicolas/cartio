'use client';

import { PanelLeftClose, PanelLeftOpen, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useSyncExternalStore, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

const DEFAULT_STORAGE_KEY = 'cartio:workspace-sidebar-collapsed';
const TOGGLE_EVENT = 'cartio:workspace-sidebar-change';
const memoryCollapsed = new Map<string, boolean>();

export type WorkspaceSidebarItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  current?: boolean | undefined;
  badge?: string | number | undefined;
} & ({ href: string; onClick?: never } | { onClick: () => void; href?: never });

export type WorkspaceSidebarGroup = {
  id: string;
  ariaLabel: string;
  title?: string | undefined;
  items: readonly WorkspaceSidebarItem[];
};

export type WorkspaceSidebarProps = {
  /** Nombre accesible opcional del `<aside>`. */
  ariaLabel?: string | undefined;
  /** Ancho expandido: `md` (`w-64`) o `lg` (`w-72`). */
  width?: 'md' | 'lg' | undefined;
  /** Si se permite contraer a solo íconos. Por defecto `true`. */
  collapsible?: boolean | undefined;
  /** Clave de `localStorage` para recordar la preferencia visual de contraído. */
  storageKey?: string | undefined;
  /** Cabecera en modo expandido (avatar/logo, título, estado). */
  header?: ReactNode | undefined;
  /** Cabecera compacta en modo contraído (por ejemplo solo avatar/logo). */
  collapsedHeader?: ReactNode | undefined;
  /** Grupos de navegación del sidebar. */
  groups: readonly WorkspaceSidebarGroup[];
  /** Contenido complementario solo visible cuando está expandido (ej.: ficha del comercio). */
  body?: ReactNode | undefined;
  /** Pie de acciones en modo expandido. */
  footer?: ReactNode | undefined;
  /** Pie compacto de solo íconos en modo contraído. */
  collapsedFooter?: ReactNode | undefined;
  className?: string | undefined;
};

function readCollapsed(storageKey: string): boolean {
  try {
    return window.localStorage.getItem(storageKey) === 'true';
  } catch {
    return memoryCollapsed.get(storageKey) ?? false;
  }
}

function writeCollapsed(storageKey: string, next: boolean): void {
  try {
    window.localStorage.setItem(storageKey, String(next));
    memoryCollapsed.delete(storageKey);
  } catch {
    // En navegación privada o storage bloqueado el cambio sigue funcionando en memoria.
    memoryCollapsed.set(storageKey, next);
  }
  window.dispatchEvent(new CustomEvent(TOGGLE_EVENT, { detail: storageKey }));
}

function useSidebarCollapsed(storageKey: string): [boolean, () => void] {
  const subscribe = useCallback(
    (onStoreChange: () => void) => {
      const handleCustom = (event: Event) => {
        if (event instanceof CustomEvent && event.detail === storageKey) onStoreChange();
      };
      const handleStorage = (event: StorageEvent) => {
        if (event.key === null || event.key === storageKey) onStoreChange();
      };
      window.addEventListener(TOGGLE_EVENT, handleCustom);
      window.addEventListener('storage', handleStorage);
      return () => {
        window.removeEventListener(TOGGLE_EVENT, handleCustom);
        window.removeEventListener('storage', handleStorage);
      };
    },
    [storageKey],
  );

  const collapsed = useSyncExternalStore(
    subscribe,
    () => readCollapsed(storageKey),
    () => false,
  );

  const toggle = useCallback(() => {
    writeCollapsed(storageKey, !readCollapsed(storageKey));
  }, [storageKey]);

  return [collapsed, toggle];
}

function SidebarItemControl({
  item,
  collapsed,
}: {
  item: WorkspaceSidebarItem;
  collapsed: boolean;
}) {
  const Icon = item.icon;
  const className = cn(
    'flex min-h-11 w-full items-center rounded-md border-2 font-sans text-sm font-semibold text-ink no-underline transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
    collapsed ? 'justify-center px-0 py-2' : 'gap-3 px-3 py-2',
    item.current
      ? 'border-ink bg-orange-soft shadow-sm'
      : 'border-transparent hover:border-line-muted hover:bg-sunken',
  );

  const content = (
    <>
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {collapsed ? (
        <span className="sr-only">{item.label}</span>
      ) : (
        <>
          <span className="min-w-0 flex-1 truncate text-left">{item.label}</span>
          {item.badge !== undefined && (
            <span className="shrink-0 rounded-sm border-2 border-ink bg-paper px-1.5 py-0.5 font-mono text-xs leading-none font-bold text-ink">
              {item.badge}
            </span>
          )}
        </>
      )}
    </>
  );

  if (item.href !== undefined) {
    return (
      <Link
        href={item.href}
        title={item.label}
        aria-current={item.current ? 'page' : undefined}
        className={className}
      >
        {content}
      </Link>
    );
  }

  return (
    <button
      type="button"
      title={item.label}
      aria-current={item.current ? 'true' : undefined}
      onClick={item.onClick}
      className={className}
    >
      {content}
    </button>
  );
}

/**
 * Barra lateral modular colapsable compartida entre perfil, admin, panel del dueño y ficha de
 * comercio. Queda delimitada verticalmente entre `TopNav` y `AppFooter`, con scroll interno propio.
 */
export function WorkspaceSidebar({
  ariaLabel,
  width = 'md',
  collapsible = true,
  storageKey = DEFAULT_STORAGE_KEY,
  header,
  collapsedHeader,
  groups,
  body,
  footer,
  collapsedFooter,
  className,
}: WorkspaceSidebarProps) {
  const [storedCollapsed, toggle] = useSidebarCollapsed(storageKey);
  const collapsed = collapsible && storedCollapsed;
  const ToggleIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = collapsed ? 'Expandir barra lateral' : 'Contraer barra lateral';

  return (
    <aside
      aria-label={ariaLabel}
      data-collapsed={collapsed ? 'true' : 'false'}
      className={cn(
        'no-print sticky top-(--top-nav-height) flex h-[calc(100dvh-var(--top-nav-height))] shrink-0 flex-col overflow-x-hidden overflow-y-auto border-r-2 border-ink bg-paper motion-safe:transition-[width] motion-safe:duration-200',
        collapsed ? 'w-18 px-2 py-3' : cn(width === 'lg' ? 'w-72' : 'w-64', 'p-4'),
        className,
      )}
    >
      {collapsed ? (
        <div className="flex flex-col items-center gap-3 pb-3">
          <button
            type="button"
            aria-expanded="false"
            aria-label={toggleLabel}
            title={toggleLabel}
            onClick={toggle}
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-ink transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          >
            <ToggleIcon aria-hidden="true" className="size-5" />
          </button>
          {collapsedHeader}
        </div>
      ) : (
        (header !== undefined || collapsible) && (
          <div className="flex items-start gap-2 pb-4">
            {header !== undefined ? <div className="min-w-0 flex-1">{header}</div> : null}
            {collapsible && (
              <button
                type="button"
                aria-expanded="true"
                aria-label={toggleLabel}
                title={toggleLabel}
                onClick={toggle}
                className={cn(
                  'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-md border-2 border-line-muted bg-cream text-ink transition-colors hover:border-ink hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
                  header === undefined && 'ml-auto',
                )}
              >
                <ToggleIcon aria-hidden="true" className="size-5" />
              </button>
            )}
          </div>
        )
      )}

      <div className="flex flex-1 flex-col gap-4">
        {groups.map((group) => (
          <nav key={group.id} aria-label={group.ariaLabel} className="flex flex-col gap-1">
            {!collapsed && group.title !== undefined && (
              <p className="px-2 pb-1 font-mono text-xs font-bold tracking-wider text-ink-muted uppercase">
                {group.title}
              </p>
            )}
            <ul className="flex flex-col gap-1.5">
              {group.items.map((item) => (
                <li key={item.id}>
                  <SidebarItemControl item={item} collapsed={collapsed} />
                </li>
              ))}
            </ul>
          </nav>
        ))}

        {!collapsed && body !== undefined && (
          <div className="flex flex-col gap-3 border-t-2 border-line-muted pt-4">{body}</div>
        )}
      </div>

      {collapsed
        ? collapsedFooter !== undefined && (
            <div className="mt-auto flex flex-col items-center gap-2 border-t-2 border-line-muted pt-3">
              {collapsedFooter}
            </div>
          )
        : footer !== undefined && (
            <div className="mt-auto flex flex-col gap-2 border-t-2 border-line-muted pt-4">
              {footer}
            </div>
          )}
    </aside>
  );
}
