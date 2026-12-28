import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';

import { CategoryLeadersShowcase } from '@/components/home/category-leaders-showcase';
import { TicketDivider } from '@/components/motion/ticket-divider';
import { SegmentedNav, SegmentedNavLink } from '@/components/ui/segmented-control';
import { routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type AuthArtwork = 'stamp' | 'feast' | 'kitchen';

const artworkConfig: Record<AuthArtwork, { src: string; caption: string; detail: string }> = {
  stamp: {
    src: '/images/editorial/stamp-craft.jpg',
    caption: 'Tus sellos, en una sola cuenta',
    detail: 'Mostrá tu QR en la caja o escaneá el del comercio y juntá recompensas sin papeles.',
  },
  feast: {
    src: '/images/editorial/hero-feast.jpg',
    caption: 'Explorá todo el recorrido en vivo',
    detail:
      'Probá Cartio como cliente, dueño de comercio o empleado en Modo caja con datos de demo.',
  },
  kitchen: {
    src: '/images/editorial/merchant-kitchen.jpg',
    caption: 'Llevá tu menú y tus sellos a la web',
    detail:
      'Publicá precios reales, otorgá sellos desde cualquier navegador y leé reseñas verificadas.',
  },
};

export type AuthShellProps = ComponentProps<'main'> & {
  artwork?: AuthArtwork | undefined;
  /** Reemplaza el arte estático por la vitrina dinámica de los 3 mejores comercios abiertos. */
  liveShowcase?: boolean | undefined;
};

/**
 * Marco común editorial de las pantallas de sesión, demo y alta de comercio.
 * En celular mantiene una columna limpia orientada a la tarea; desde `lg`, presenta un panel
 * izquierdo en `ink` (arte editorial estático o vitrina dinámica de comercios abiertos).
 */
export function AuthShell({
  children,
  className,
  artwork = 'stamp',
  liveShowcase = false,
  ...props
}: AuthShellProps) {
  const art = artworkConfig[artwork];

  return (
    <div className="min-h-dvh w-full bg-cream lg:grid lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      {/* Panel izquierdo de escritorio: interactivo cuando usa vitrina viva, decorativo en caso contrario. */}
      {liveShowcase ? (
        <aside
          aria-label="Comercios abiertos mejor puntuados"
          className="hidden flex-col justify-between border-r-3 border-ink bg-ink text-cream lg:flex"
        >
          <div className="flex flex-1 flex-col items-center justify-center px-8 py-10 xl:px-12">
            <CategoryLeadersShowcase
              compact
              fallbackImage={art.src}
              fallbackCaption={art.caption}
              fallbackDetail={art.detail}
            />
          </div>

          <TicketDivider variant="checker-orange" className="border-b-0" />
        </aside>
      ) : (
        <div
          aria-hidden="true"
          className="hidden flex-col justify-between border-r-3 border-ink bg-ink text-cream lg:flex"
        >
          <div className="flex flex-1 flex-col items-center justify-center gap-6 px-10 py-12 xl:px-14">
            <div className="w-full max-w-md rounded-lg border-3 border-cream bg-cream p-2 shadow-[6px_6px_0_0_var(--color-orange)]">
              <div className="aspect-[4/3] overflow-hidden rounded-md border-2 border-ink bg-sunken">
                {/* eslint-disable-next-line @next/next/no-img-element -- Asset editorial estático en public/images/editorial */}
                <img
                  src={art.src}
                  alt=""
                  loading="eager"
                  decoding="sync"
                  className="size-full object-cover"
                />
              </div>
              <div className="mt-2 rounded-md border-2 border-ink bg-paper p-3.5 text-ink">
                <p className="font-display text-lg leading-snug font-extrabold">{art.caption}</p>
                <p className="mt-1 font-sans text-xs text-ink-muted">{art.detail}</p>
              </div>
            </div>
            <p className="max-w-md text-center font-mono text-xs text-cream/75">
              Corrientes capital · Menús reales · Sellos QR · Reseñas verificadas
            </p>
          </div>

          <TicketDivider variant="checker-orange" className="border-b-0" />
        </div>
      )}

      <main
        className={cn(
          'mx-auto flex min-h-dvh w-full max-w-120 flex-col gap-6 px-4 py-6 sm:justify-center sm:py-12 lg:px-8',
          className,
        )}
        {...props}
      >
        <Link
          href={routes.home}
          className="inline-flex min-h-11 items-center gap-2 self-start font-display text-2xl font-extrabold tracking-tight text-ink no-underline"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Ícono SVG propio de Cartio */}
          <img src="/icons/icon.svg" alt="" width={36} height={36} className="size-9" />
          <span>cartio</span>
        </Link>
        {children}
      </main>
    </div>
  );
}

/** La tarjeta del formulario: sin caja en el celular, tarjeta con `shadow-lg` desde `sm`. */
export function AuthCard({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'flex flex-col gap-4 sm:rounded-lg sm:border-2 sm:border-ink sm:bg-paper sm:p-6 sm:shadow-lg',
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
