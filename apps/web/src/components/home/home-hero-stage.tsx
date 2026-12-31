'use client';

import {
  ArrowDown,
  Map as MapIcon,
  Play,
  QrCode,
  ShieldCheck,
  Sparkles,
  UtensilsCrossed,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useOptionalAssistant } from '@/components/assistant/assistant-provider';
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
  const assistant = useOptionalAssistant();
  const router = useRouter();

  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="@container grid w-full grid-cols-1 border-b-2 border-ink lg:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]"
    >
      {/* Mitad izquierda: Naranja editorial con textura SVG de cocina y texto tinta (6,3:1 AA). */}
      <div className="relative flex flex-col justify-center overflow-hidden bg-orange px-4 py-10 text-ink lg:py-14 lg:pr-12 lg:pl-[max(1rem,calc((100cqw-72rem)/2+1rem))]">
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
            <Link
              href={`${routes.home}?mode=platos#explorar`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-ink px-5 font-sans text-sm font-bold text-cream shadow-[4px_4px_0_0_var(--color-cream)] motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink motion-reduce:hover:translate-x-0 motion-reduce:hover:translate-y-0 motion-reduce:active:translate-x-0 motion-reduce:active:translate-y-0"
            >
              <span>Explorar platos</span>
              <ArrowDown aria-hidden="true" className="size-5 shrink-0" />
            </Link>
            {demoEnabled ? (
              <Button
                asChild
                variant="secondary"
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <Link href={routes.demo}>
                  <Play aria-hidden="true" />
                  <span>Probar demo</span>
                </Link>
              </Button>
            ) : (
              <Button
                asChild
                variant="secondary"
                className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <Link href={`${routes.home}?view=map#explorar`}>
                  <MapIcon aria-hidden="true" />
                  <span>Ver mapa</span>
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="secondary"
              className="focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              onClick={() => {
                if (assistant) {
                  assistant.setOpen(true);
                } else {
                  router.push(routes.assistant);
                }
              }}
            >
              <Sparkles aria-hidden="true" />
              <span>Preguntar a la IA</span>
            </Button>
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
      <div className="relative flex items-center justify-center bg-ink px-4 pt-8 pb-14 text-cream lg:pt-10 lg:pb-12 lg:pr-[max(1rem,calc((100cqw-72rem)/2+1rem))] lg:pl-10">
        <CategoryLeadersShowcase fallbackImage="/images/editorial/hero-feast.jpg" />
      </div>
    </section>
  );
}

/**
 * Cabecera compacta para usuarios con sesión iniciada o en verificación.
 * Los accesos directos del rol viven en `TopNav` para evitar duplicar barras de botones.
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

  return (
    <section
      aria-labelledby="welcome-heading"
      className="w-full border-b-2 border-ink bg-ink text-cream"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-5">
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
    </section>
  );
}
