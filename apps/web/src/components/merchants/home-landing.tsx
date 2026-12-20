'use client';

import { Gift, QrCode, Sparkles, Stamp, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-provider';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';

import { MerchantsDirectory } from './merchants-directory';

const sampleStampSlots = [true, true, true, true, false] as const;

const howItWorksItems = [
  {
    id: 'menus',
    icon: UtensilsCrossed,
    title: 'Menús y precios reales',
    description:
      'Consultá platos, etiquetas alimentarias, horarios y qué comercios están abiertos ahora.',
  },
  {
    id: 'stamps',
    icon: QrCode,
    title: 'Sellos con QR y recompensas',
    description:
      'Escaneá el QR en tu visita, acumulá sellos sin apps extra y canjeá productos del menú.',
  },
  {
    id: 'reviews',
    icon: Sparkles,
    title: 'Reseñas verificadas y asistente',
    description: 'Leé opiniones de personas que realmente fueron y preguntale a la IA dónde comer.',
  },
] as const;

function VisitorHero({ demoEnabled }: { demoEnabled: boolean }) {
  return (
    <section
      aria-labelledby="landing-hero-heading"
      className="grid items-center gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.95fr)]"
    >
      <div className="flex flex-col items-start gap-4">
        <h1
          id="landing-hero-heading"
          className="font-display text-3xl leading-[1.08] font-extrabold tracking-tight text-balance sm:text-4xl lg:text-[2.75rem]"
        >
          Descubrí menús de tu barrio, sumá sellos y canjeá recompensas
        </h1>
        <p className="max-w-[65ch] text-base text-ink-muted">
          Cartio reúne los menús reales de comercios gastronómicos, un cartón de sellos por visita
          con QR, reseñas verificadas y un asistente de IA para decidir dónde ir.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {demoEnabled ? (
            <Button asChild>
              <Link href={routes.demo}>Probar demo en un clic</Link>
            </Button>
          ) : (
            <Button asChild>
              <a href="#comercios">Explorar comercios</a>
            </Button>
          )}
          <Button asChild variant="secondary">
            <Link href={routes.merchantOnboarding}>Sumá tu comercio</Link>
          </Button>
          {demoEnabled && (
            <a
              href="#comercios"
              className="inline-flex min-h-11 items-center px-2 font-sans text-sm font-semibold text-blue underline underline-offset-4"
            >
              Ver comercios
            </a>
          )}
        </div>
      </div>

      <Card className="hidden gap-4 p-5 shadow-lg md:flex">
        <div className="flex items-center justify-between gap-2">
          <span className="font-display text-base font-bold text-ink">
            Ejemplo de cartón de sellos
          </span>
          <span className="font-mono text-xs font-semibold text-ink-muted tabular-nums">
            4 / 5 sellos
          </span>
        </div>
        <p className="text-sm font-medium text-ink-muted">Café de barrio</p>
        <div aria-hidden="true" className="grid grid-cols-5 gap-2">
          {sampleStampSlots.map((filled, index) =>
            filled ? (
              <div
                key={index}
                className="flex aspect-square items-center justify-center rounded-md border-2 border-ink bg-lime text-ink"
              >
                <Stamp className="size-5" />
              </div>
            ) : (
              <div
                key={index}
                className="flex aspect-square items-center justify-center rounded-md border-2 border-dashed border-ink bg-sunken text-ink-muted"
              >
                <Gift className="size-5" />
              </div>
            ),
          )}
        </div>
        <Badge variant="reward" className="w-fit">
          <Gift aria-hidden="true" />
          <span>5 sellos · Café de especialidad</span>
        </Badge>
        <p className="text-xs text-ink-muted">
          Sumás 1 sello por día al escanear el QR en el comercio.
        </p>
      </Card>
    </section>
  );
}

function HowItWorksSection() {
  return (
    <section aria-labelledby="how-it-works-heading" className="flex flex-col gap-4">
      <h2 id="how-it-works-heading" className="font-display text-2xl font-extrabold tracking-tight">
        Cómo funciona Cartio
      </h2>
      <div className="grid grid-cols-1 divide-y-2 divide-ink rounded-lg border-2 border-ink bg-paper shadow-md md:grid-cols-3 md:divide-x-2 md:divide-y-0">
        {howItWorksItems.map(({ id, icon: Icon, title, description }) => (
          <div key={id} className="flex flex-col gap-2 p-5">
            <Icon aria-hidden="true" className="size-5 text-ink" />
            <h3 className="font-display text-lg font-bold text-ink">{title}</h3>
            <p className="text-sm text-ink-muted">{description}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function MerchantCtaBand() {
  return (
    <section aria-labelledby="for-merchants-heading">
      <div className="flex flex-col gap-4 rounded-lg border-2 border-ink bg-paper p-6 shadow-md md:flex-row md:items-center md:justify-between">
        <div className="flex max-w-[60ch] flex-col gap-1.5">
          <h2
            id="for-merchants-heading"
            className="font-display text-2xl font-extrabold tracking-tight"
          >
            ¿Tenés un comercio gastronómico?
          </h2>
          <p className="text-sm text-ink-muted">
            Para cafeterías, panaderías, heladerías, locales de comida rápida, bares y restaurantes:
            publicá tu menú digital, armá tu programa de sellos con QR desde cualquier navegador y
            recibí reseñas verificadas.
          </p>
        </div>
        <div className="shrink-0">
          <Button asChild>
            <Link href={routes.merchantOnboarding}>Sumá tu comercio</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}

/**
 * Inicio público: los visitantes ven la presentación de Cartio y el acceso directo al modo demo y
 * al alta de comercios; quienes ya tienen sesión (o mientras se verifica) ven directo el catálogo.
 */
export function HomeLanding() {
  const { status } = useSession();
  const demoEnabled = isDemoModeEnabled();

  if (status !== 'visitor') {
    return <MerchantsDirectory />;
  }

  return (
    <div className="flex flex-col gap-10">
      <VisitorHero demoEnabled={demoEnabled} />
      <HowItWorksSection />
      <MerchantsDirectory id="comercios" headingLevel={2} />
      <MerchantCtaBand />
    </div>
  );
}
