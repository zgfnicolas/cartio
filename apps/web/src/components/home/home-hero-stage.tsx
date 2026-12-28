'use client';

import {
  ArrowDownRight,
  Heart,
  MapPin,
  QrCode,
  ShieldCheck,
  UtensilsCrossed,
  WalletCards,
} from 'lucide-react';
import Link from 'next/link';

import { CategoryLeadersShowcase } from '@/components/home/category-leaders-showcase';
import { HeroKitchenBackdrop } from '@/components/home/hero-kitchen-backdrop';
import { Button } from '@/components/ui/button';
import type { NavigationAudience } from '@/lib/navigation/destinations';
import { routes } from '@/lib/routes';

const HERO_PROOFS = [
  { id: 'menus', icon: UtensilsCrossed, label: 'Menús y precios reales' },
  { id: 'stamps', icon: QrCode, label: '1 sello por día por comercio con QR' },
  { id: 'reviews', icon: ShieldCheck, label: 'Reseñas verificadas' },
] as const;

export type HomeHeroStageProps = {
  demoEnabled: boolean;
};

/**
 * Escenario dual a sangre (Opción A — "Mesa Abierta en Dos Velocidades"):
 * izquierda en `orange` con ilustraciones de cocina animadas suavemente, titular display y CTAs
 * claros; derecha en `ink` con el mejor comercio abierto de cada tipo (portada real o banner propio).
 */
export function HomeHeroStage({ demoEnabled }: HomeHeroStageProps) {
  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="grid w-full border-b-2 border-ink lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]"
    >
      {/* Mitad izquierda: Naranja editorial con textura SVG de cocina y texto tinta (6,3:1 AA). */}
      <div className="relative flex flex-col justify-center overflow-hidden bg-orange px-5 py-10 text-ink sm:px-8 lg:px-12 lg:py-14 xl:pl-[max(3rem,calc((100vw-72rem)/2+1rem))]">
        <HeroKitchenBackdrop />

        <div className="relative z-10 flex max-w-2xl flex-col gap-5">
          <h1
            id="landing-hero-heading"
            className="font-display text-[clamp(2.45rem,5.2vw,4.35rem)] leading-[0.95] font-extrabold tracking-[-0.035em] text-balance text-ink"
          >
            Elegí qué comer hoy, sumá sellos y canjeá recompensas
          </h1>

          <p className="max-w-[54ch] font-sans text-base font-medium text-ink sm:text-lg">
            Menús reales de Corrientes capital, cartones de sellos con QR en una sola cuenta y
            reseñas verificadas de gente que de verdad fue.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <a
              href="#explorar"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-ink px-5 font-sans text-sm font-bold text-cream shadow-[4px_4px_0_0_var(--color-cream)] transition-[transform,box-shadow] duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-ink/95 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
            >
              Explorar ahora
              <ArrowDownRight aria-hidden="true" className="size-4" />
            </a>
            {demoEnabled ? (
              <Button asChild variant="secondary">
                <Link href={routes.demo}>Probar demo en un clic</Link>
              </Button>
            ) : (
              <Button asChild variant="secondary">
                <Link href={`${routes.home}?view=map#explorar`}>Ver mapa</Link>
              </Button>
            )}
            <a
              href="#como-funciona"
              className="inline-flex min-h-11 items-center rounded-md px-2 font-sans text-sm font-bold text-ink underline decoration-2 underline-offset-4 transition-colors hover:text-ink/80"
            >
              Cómo funciona
            </a>
          </div>

          <ul
            aria-label="Qué encontrás en Cartio"
            className="flex flex-wrap gap-x-5 gap-y-2 border-t border-ink/25 pt-4"
          >
            {HERO_PROOFS.map(({ id, icon: Icon, label }) => (
              <li
                key={id}
                className="inline-flex items-center gap-2 font-sans text-sm font-semibold text-ink"
              >
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Mitad derecha: Ganador abierto ahora por cada tipo de comercio de la BD. */}
      <div className="relative flex items-center justify-center bg-ink px-5 pt-8 pb-14 text-cream sm:px-8 lg:px-10 lg:pt-10 lg:pb-12 xl:pr-[max(2.5rem,calc((100vw-72rem)/2+1rem))]">
        <CategoryLeadersShowcase fallbackImage="/images/editorial/hero-feast.jpg" />
      </div>
    </section>
  );
}

const AUTH_SHORTCUTS = [
  {
    id: 'stamps',
    label: 'Mis sellos',
    href: routes.stamps,
    icon: WalletCards,
    external: false,
    customerOnly: true,
  },
  {
    id: 'qr',
    label: 'Mi QR',
    href: routes.myQr,
    icon: QrCode,
    external: false,
    customerOnly: true,
  },
  {
    id: 'favorites',
    label: 'Favoritos',
    href: routes.favorites,
    icon: Heart,
    external: false,
    customerOnly: true,
  },
  {
    id: 'explore',
    label: 'Explorar',
    href: '#explorar',
    icon: MapPin,
    external: true,
    customerOnly: false,
  },
] as const;

/**
 * Cabecera compacta para usuarios con sesión iniciada o en verificación.
 * Respeta RN-27: solo los clientes autenticados ven `Mis sellos`, `Mi QR` y `Favoritos`.
 */
export function AuthenticatedWelcomeStrip({
  userName,
  audiences,
}: {
  userName?: string | undefined;
  audiences: readonly NavigationAudience[];
}) {
  const firstName = userName?.trim().split(/\s+/)[0];
  const canUseCustomerShortcuts = audiences.every((audience) => audience === 'customer');
  const shortcuts = AUTH_SHORTCUTS.filter(
    (shortcut) => !shortcut.customerOnly || canUseCustomerShortcuts,
  );

  return (
    <section
      aria-labelledby="welcome-heading"
      className="w-full border-b-2 border-ink bg-ink text-cream"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-4 py-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1
            id="welcome-heading"
            className="font-display text-2xl font-extrabold tracking-tight text-cream sm:text-3xl"
          >
            {firstName ? `¿Qué comemos hoy, ${firstName}?` : '¿Qué comemos hoy?'}
          </h1>
          <p className="text-sm text-cream/85">
            {canUseCustomerShortcuts
              ? 'Explorá comercios abiertos, platos mejor puntuados y tus sellos en un solo lugar.'
              : 'Explorá comercios abiertos y platos publicados en el directorio.'}
          </p>
        </div>

        <nav aria-label="Accesos rápidos" className="flex flex-wrap gap-2">
          {shortcuts.map(({ id, label, href, icon: Icon, external }) => {
            const className =
              'inline-flex min-h-11 items-center gap-2 rounded-md border-2 border-cream bg-cream/10 px-3.5 font-sans text-sm font-semibold text-cream transition-colors hover:bg-lime hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime';
            return external ? (
              <a key={id} href={href} className={className}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
              </a>
            ) : (
              <Link key={id} href={href} className={className}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
