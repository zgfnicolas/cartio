import Link from 'next/link';

import { RoleBadge } from '@/components/profile/role-badge';
import { UserAvatar } from '@/components/profile/user-avatar';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import type { NavigationAccount, NavigationItem } from '@/lib/navigation/destinations';
import type { SessionRole } from '@/lib/navigation/session-role';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { BrandLink } from './brand-link';

export type TopNavUser = {
  name: string;
  photoUrl: string | null;
};

export type TopNavProps = {
  items: NavigationItem[];
  account: NavigationAccount;
  /** Nombre y foto de quien ingresó; `undefined` mientras `GET /me` no llegó. */
  user: TopNavUser | undefined;
  /** `GET /me` falló: sin nombre ni foto, la cuenta queda como un enlace "Perfil" y no como esqueleto. */
  userFailed?: boolean;
  /** Rol de la sesión (#369); `undefined` mientras no se sabe. */
  sessionRole?: SessionRole | undefined;
};

function AccountSlot({
  account,
  user,
  userFailed,
}: Pick<TopNavProps, 'account' | 'user' | 'userFailed'>) {
  if (account.kind === 'visitor') {
    const demoEnabled = isDemoModeEnabled();
    return (
      <div className="flex items-center gap-2">
        <Link
          href={routes.merchantOnboarding}
          className="inline-flex min-h-11 items-center rounded-md px-3 font-sans text-sm font-semibold text-ink underline-offset-4 hover:underline"
        >
          Sumá tu comercio
        </Link>
        {demoEnabled && (
          <Link
            href={routes.demo}
            className="inline-flex min-h-11 items-center rounded-md px-3 font-sans text-sm font-semibold text-blue underline underline-offset-4"
          >
            Probar demo
          </Link>
        )}
        <Button asChild variant="secondary">
          <Link href={account.href}>Ingresar</Link>
        </Button>
      </div>
    );
  }
  if (account.kind === 'user' && !user && userFailed) {
    return (
      <Button asChild variant="secondary">
        <Link href={account.href} aria-current={account.current ? 'page' : undefined}>
          Perfil
        </Link>
      </Button>
    );
  }
  if (account.kind === 'checking' || !user) {
    return (
      <div aria-busy="true" className="flex items-center">
        <span className="sr-only">Cargando tu sesión…</span>
        <Skeleton className="size-8 rounded-full" />
      </div>
    );
  }
  // Sin subrayado: caería también sobre la inicial del avatar, que es texto (#186).
  return (
    <Link
      href={account.href}
      aria-current={account.current ? 'page' : undefined}
      // Incluye el nombre visible, así el control por voz lo encuentra diciendo lo que se ve.
      aria-label={`Tu perfil: ${user.name}`}
      className={cn(
        'inline-flex min-h-11 max-w-56 min-w-0 items-center gap-2 rounded-md border-2 px-2',
        'font-sans text-sm font-semibold text-ink no-underline',
        account.current ? 'border-ink bg-blue-soft' : 'border-transparent',
      )}
    >
      <UserAvatar name={user.name} photoUrl={user.photoUrl} alt="" size="sm" />
      <span className="truncate">{user.name}</span>
    </Link>
  );
}

/**
 * Encabezado de la app. En el celular, solo el logo (los destinos van en la barra inferior); desde
 * `md`, la barra superior del cliente: logo, destinos centrados con el actual subrayado en
 * `orange` y la cuenta a la derecha (docs/screens.md › Navegación).
 */
export function TopNav({ items, account, user, userFailed = false, sessionRole }: TopNavProps) {
  return (
    <header className="border-b-2 border-ink bg-paper">
      <div className="mx-auto flex h-14 w-full max-w-5xl items-center gap-6 px-4 md:h-18">
        <BrandLink />
        <nav aria-label="Principal" className="hidden flex-1 justify-center md:flex">
          <ul className="flex items-stretch gap-2">
            {items.map(({ id, href, label, current }) => (
              <li key={id} className="flex">
                <Link
                  href={href}
                  aria-current={current ? 'page' : undefined}
                  className={cn(
                    'inline-flex min-h-11 items-center border-b-[3px] px-3 pt-[3px]',
                    'font-sans text-[15px] font-medium text-ink',
                    current ? 'border-orange' : 'border-transparent',
                  )}
                >
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto hidden min-w-0 items-center gap-2 md:flex">
          {account.kind === 'user' && user && sessionRole && <RoleBadge role={sessionRole} />}
          <AccountSlot account={account} user={user} userFailed={userFailed} />
        </div>
      </div>
    </header>
  );
}
