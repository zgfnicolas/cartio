import {
  ArrowRight,
  Check,
  Gift,
  QrCode,
  ShieldCheck,
  Sparkles,
  Stamp,
  Store,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';

import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { SectionBand } from '@/components/ui/section-band';
import { routes } from '@/lib/routes';

const STAMP_STEPS = [
  {
    number: '01',
    title: 'Visitás y escaneás',
    description:
      'Cuando pagás en el comercio, escaneás su QR o mostrás el tuyo en caja. El token vence en 60 segundos y vale una sola vez.',
    icon: QrCode,
  },
  {
    number: '02',
    title: 'Sumás en tu cartón',
    description:
      'El servidor valida tu visita (1 sello por día por comercio) y se actualiza tu cartón digital sin bajar ninguna app extra.',
    icon: Stamp,
  },
  {
    number: '03',
    title: 'Canjeás tu recompensa',
    description:
      'Al completar los sellos, generás un código de canje de 6 dígitos de un solo uso y el empleado lo valida en Modo caja.',
    icon: Gift,
  },
] as const;

const DIFFERENTIALS = [
  {
    id: 'verified-reviews',
    icon: ShieldCheck,
    title: 'Reseñas 100 % verificadas',
    description:
      'Solo opina quien registró una visita real en el comercio. Sin puntuaciones anónimas ni reseñas inventadas.',
  },
  {
    id: 'grounded-ai',
    icon: Sparkles,
    title: 'Asistente de IA sin inventos',
    description:
      'Preguntá qué comer según tu presupuesto, barrio o dieta: solo responde con platos, comercios y reseñas cargados en el sistema.',
  },
] as const;

const CUSTOMER_CAPABILITIES = [
  'Explorar menús reales con precios, horarios y etiquetas alimentarias (sin TACC, vegano, vegetariano).',
  'Juntar sellos con QR en todos los comercios adheridos desde una sola cuenta (1 por día por comercio).',
  'Canjear recompensas al instante con códigos de canje de un solo uso validados en caja.',
  'Guardar tus comercios favoritos y dejar reseñas verificadas con fotos de tus visitas.',
  'Consultar al asistente de IA qué plato o comercio encaja mejor con lo que tenés ganas de comer.',
] as const;

const OWNER_CAPABILITIES = [
  'Publicar y actualizar tu menú, fotos, precios, categorías y horarios de atención al instante.',
  'Configurar tu programa de sellos y recompensas con la cantidad de visitas que elijas.',
  'Dar acceso de Modo caja a tus empleados para validar sellos y canjes en segundos desde el celular.',
  'Responder reseñas verificadas y cuidar la reputación de tu comercio frente a nuevos clientes.',
  'Analizar métricas, horarios pico, retención, OKRs y exportar informes en Excel, CSV y PDF.',
] as const;

/**
 * Circuito editorial continuo de sellos y canjes + los 2 diferenciales clave (sin cards).
 */
export function StampsAndRedemptionsSection() {
  return (
    <SectionBand id="como-funciona" tone="sunken" className="border-b-2 border-ink">
      <ScrollReveal className="flex flex-col gap-8">
        <PageHeader
          headingLevel={2}
          title="Cómo funcionan los sellos y canjes"
          description="Un circuito pensado para premiar cada visita sin cartones perdidos ni aplicaciones extra."
        />

        <ol className="grid grid-cols-1 gap-8 border-t-2 border-ink pt-7 md:grid-cols-3 md:gap-0 md:divide-x-2 md:divide-ink/20">
          {STAMP_STEPS.map(({ number, title, description, icon: Icon }) => (
            <li key={number} className="flex flex-col gap-3 md:px-6 md:first:pl-0 md:last:pr-0">
              <div className="flex items-center gap-3">
                <span className="font-mono text-4xl leading-none font-extrabold text-orange tabular-nums">
                  {number}
                </span>
                <span
                  aria-hidden="true"
                  className="flex-1 border-t-2 border-dashed border-ink/35"
                />
                <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-lime text-ink">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
              </div>
              <h3 className="font-display text-xl font-extrabold text-ink">{title}</h3>
              <p className="text-sm text-ink-muted">{description}</p>
            </li>
          ))}
        </ol>

        <div className="grid grid-cols-1 gap-6 border-y-2 border-ink py-6 md:grid-cols-2 md:gap-0 md:divide-x-2 md:divide-ink/20">
          {DIFFERENTIALS.map(({ id, icon: Icon, title, description }) => (
            <div key={id} className="flex items-start gap-4 md:px-6 md:first:pl-0 md:last:pr-0">
              <Icon aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-blue" />
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-lg font-extrabold text-ink">{title}</h3>
                <p className="text-sm text-ink-muted">{description}</p>
              </div>
            </div>
          ))}
        </div>
      </ScrollReveal>
    </SectionBand>
  );
}

/**
 * Comparativa de los dos roles principales de la app: Cliente y Dueño de comercio.
 */
export function RolesComparisonSection() {
  return (
    <SectionBand tone="cream">
      <ScrollReveal className="flex flex-col gap-6">
        <PageHeader
          headingLevel={2}
          title="Dos roles, una misma mesa"
          description="Tanto si salís a comer como si gestionás un comercio, todo ocurre en el mismo lugar y con reglas claras."
        />

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Panel Cliente */}
          <article className="flex flex-col gap-5 rounded-lg border-2 border-ink bg-paper p-6 shadow-md sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-2xl font-extrabold text-ink">Para clientes</h3>
                <p className="text-sm text-ink-muted">
                  Descubrí dónde comer, juntá recompensas y guardá tus favoritos.
                </p>
              </div>
              <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-md border-2 border-ink bg-lime text-ink shadow-sm">
                <UserRound aria-hidden="true" className="size-6" />
              </span>
            </div>

            <ul className="flex flex-1 flex-col gap-2.5 text-sm text-ink">
              {CUSTOMER_CAPABILITIES.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-ink bg-lime text-ink">
                    <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="border-t border-line-muted pt-4">
              <Button asChild>
                <Link href={routes.register}>
                  Crear cuenta gratis
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </article>

          {/* Panel Dueño de comercio */}
          <article className="flex flex-col gap-5 rounded-lg border-2 border-ink bg-ink p-6 text-cream shadow-md sm:p-7">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1">
                <h3 className="font-display text-2xl font-extrabold text-cream">
                  Para dueños de comercios
                </h3>
                <p className="text-sm text-cream/85">
                  Controlá tu menú, fidelizá clientes y decidí con datos reales.
                </p>
              </div>
              <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-md border-2 border-cream bg-orange text-ink">
                <Store aria-hidden="true" className="size-6" />
              </span>
            </div>

            <ul className="flex flex-1 flex-col gap-2.5 text-sm text-cream/95">
              {OWNER_CAPABILITIES.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-ink bg-orange text-ink">
                    <Check aria-hidden="true" className="size-3.5" strokeWidth={3} />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <div className="border-t border-cream/20 pt-4">
              <a
                href="#sumar-comercio"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border-2 border-cream bg-orange px-4 font-sans text-sm font-bold text-ink shadow-[3px_3px_0_0_var(--color-cream)] transition-[transform,box-shadow] duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              >
                Conocé cómo sumar tu comercio
                <ArrowRight aria-hidden="true" className="size-4" />
              </a>
            </div>
          </article>
        </div>
      </ScrollReveal>
    </SectionBand>
  );
}
