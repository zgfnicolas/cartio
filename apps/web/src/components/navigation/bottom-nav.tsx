import { LogIn, User, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import type { NavigationAccount, NavigationItem } from '@/lib/navigation/destinations';
import { cn } from '@/lib/utils';

export type BottomNavProps = {
  items: NavigationItem[];
  /** El lugar de la cuenta al final de la barra; el panel del dueño no lo lleva. */
  account?: NavigationAccount;
  /** Un último lugar propio, como "Más" en el panel del dueño. */
  children?: ReactNode;
};

/**
 * Lo que la barra inferior le deja libre al contenido. El layout lo usa como `padding-bottom` para
 * que la barra no tape nada; vale 0 mientras la barra está oculta por el teclado (`globals.css`).
 */
export const bottomNavOffsetClass = 'pb-(--bottom-nav-offset) md:pb-0';

function BottomNavLink({
  href,
  label,
  icon: Icon,
  current,
}: {
  href: string;
  label: string;
  icon: LucideIcon;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'flex h-full flex-col items-center justify-center gap-0.5 rounded-md text-ink',
        'font-sans text-[11px] leading-tight font-semibold',
        current && 'bg-blue-soft',
      )}
    >
      <Icon aria-hidden="true" className="size-6" />
      <span className="max-w-full truncate">{label}</span>
    </Link>
  );
}

/**
 * Barra inferior del celular (docs/screens.md › Navegación): destinos de igual ancho y, al final,
 * la cuenta ("Perfil", o "Ingresar" sin sesión). Fija abajo, con la zona segura de la PWA. Desde
 * `md` la reemplaza la barra superior. Su nombre difiere del de la barra superior porque en jsdom
 * (sin CSS) conviven las dos, y dos regiones de navegación no pueden llamarse igual.
 */
export function BottomNav({ items, account, children }: BottomNavProps) {
  return (
    <nav
      aria-label="Principal, barra inferior"
      className={cn(
        'bottom-nav fixed inset-x-0 bottom-0 z-40 border-t-2 border-ink bg-paper md:hidden',
        'motion-safe:transition-[translate] motion-safe:duration-150',
        'pb-[env(safe-area-inset-bottom)]',
      )}
    >
      <ul className="grid h-15 auto-cols-[minmax(0,1fr)] grid-flow-col gap-1 px-1 py-1">
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <BottomNavLink {...item} />
          </li>
        ))}
        {account && (
          <li className="min-w-0">
            {account.kind === 'checking' ? (
              <div aria-busy="true" className="flex h-full flex-col items-center justify-center">
                <span className="sr-only">Cargando tu sesión…</span>
                <Skeleton className="size-6 rounded-full" />
                <Skeleton className="mt-1 h-2.5 w-10" />
              </div>
            ) : account.kind === 'visitor' ? (
              <BottomNavLink href={account.href} label="Ingresar" icon={LogIn} current={false} />
            ) : (
              <BottomNavLink
                href={account.href}
                label="Perfil"
                icon={User}
                current={account.current}
              />
            )}
          </li>
        )}
        {children !== undefined && <li className="min-w-0">{children}</li>}
      </ul>
    </nav>
  );
}
