import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { SegmentedNav, SegmentedNavLink } from '@/components/ui/segmented-control';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

// Marco común de las pantallas de sesión (docs/screens.md › HU-01 y HU-23): el logo arriba a la
// izquierda y una columna de 480 px. Desde `sm`, el contenido va en una tarjeta `paper` con sombra
// (`01-login-desktop`); en el celular, directo sobre el fondo.

/** El marco de la página: el logo y la columna. Es el `main` de la pantalla. */
export function AuthShell({ children, className, ...props }: ComponentProps<'main'>) {
  return (
    <main
      className={cn(
        'mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6 sm:justify-center sm:py-12',
        className,
      )}
      {...props}
    >
      <Link
        href={routes.home}
        className="self-start font-display text-2xl font-extrabold tracking-tight text-ink no-underline"
      >
        cartio
      </Link>
      {children}
    </main>
  );
}

/** La tarjeta del formulario: sin caja en el celular, tarjeta con `shadow-lg` desde `sm`. */
export function AuthCard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:rounded-md sm:border-2 sm:border-ink sm:bg-paper sm:p-4 sm:shadow-lg',
        className,
      )}
      {...props}
    />
  );
}

/** "Iniciar sesión | Crear cuenta": dos enlaces a otra ruta, no pestañas. */
export function AuthTabs({ current }: { current: 'login' | 'register' }) {
  return (
    <SegmentedNav aria-label="Cuenta">
      <SegmentedNavLink asChild current={current === 'login'}>
        <Link href={routes.login}>Iniciar sesión</Link>
      </SegmentedNavLink>
      <SegmentedNavLink asChild current={current === 'register'}>
        <Link href={routes.register}>Crear cuenta</Link>
      </SegmentedNavLink>
    </SegmentedNav>
  );
}

/** Al pie de ingreso y registro: seguir sin cuenta y, opcionalmente, alta de comercio. */
export function AuthFooter({
  children,
  showMerchantOnboardingLink = false,
}: {
  children?: ReactNode;
  showMerchantOnboardingLink?: boolean;
}) {
  return (
    <footer className="flex flex-col gap-1 border-t border-line-muted pt-4">
      <Link
        href={routes.home}
        className="inline-flex min-h-11 items-center self-start font-sans text-sm font-semibold text-blue underline underline-offset-4"
      >
        Ver el menú sin cuenta
      </Link>
      {showMerchantOnboardingLink && (
        <Link
          href={routes.merchantOnboarding}
          className="inline-flex min-h-11 items-center self-start font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          ¿Tenés un comercio? Sumalo a Cartio
        </Link>
      )}
      <p className="font-sans text-xs text-ink-muted">
        {children ?? 'Los menús se ven sin registrarte. La cuenta es para sumar sellos.'}
      </p>
    </footer>
  );
}
