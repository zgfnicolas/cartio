import { ArrowRight } from 'lucide-react';
import Link from 'next/link';

import { ParallaxFrame } from '@/components/motion/parallax-frame';
import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { Button } from '@/components/ui/button';
import { routes } from '@/lib/routes';
import { editorialImage } from '@/lib/images/editorial';

const MERCHANT_HIGHLIGHTS = [
  { id: 'menu', label: 'Carta en vivo', detail: 'Precios, fotos y horarios' },
  { id: 'cashier', label: 'Modo caja QR', detail: 'Sellos y canjes en segundos' },
  { id: 'reports', label: 'Métricas y reportes', detail: 'Excel, CSV y PDF' },
] as const;

/**
 * Banda arquitectónica a sangre para sumar comercios gastronómicos: dos mitades iguales sin
 * tarjeta redondeada, con tira de capacidades separadas por líneas y fotografía editorial a borde.
 */
export function MerchantCtaBand() {
  return (
    <section
      id="sumar-comercio"
      aria-labelledby="merchant-cta-heading"
      className="@container grid w-full grid-cols-1 border-t-2 border-ink bg-cream lg:grid-cols-2"
    >
      <div className="flex flex-col justify-center bg-sunken px-4 py-12 lg:py-16 lg:pr-12 lg:pl-[max(1rem,calc((100cqw-72rem)/2+1rem))]">
        <ScrollReveal className="flex max-w-xl flex-col gap-6">
          <h2
            id="merchant-cta-heading"
            className="font-display text-3xl leading-[1.02] font-extrabold tracking-tight text-balance text-ink sm:text-4xl lg:text-[2.75rem]"
          >
            ¿Tenés un comercio gastronómico?
          </h2>
          <p className="max-w-[52ch] text-base text-ink-muted">
            Publicá tu menú digital, armá tu programa de sellos con QR desde cualquier navegador y
            seguí tus métricas y reseñas verificadas en tiempo real.
          </p>

          <dl className="grid grid-cols-1 gap-4 border-y-2 border-ink py-4 sm:grid-cols-3 sm:gap-0 sm:divide-x-2 sm:divide-ink/20">
            {MERCHANT_HIGHLIGHTS.map(({ id, label, detail }) => (
              <div key={id} className="flex flex-col gap-0.5 sm:px-4 sm:first:pl-0 sm:last:pr-0">
                <dt className="font-display text-sm font-extrabold text-ink">{label}</dt>
                <dd className="text-xs text-ink-muted">{detail}</dd>
              </div>
            ))}
          </dl>

          <div className="pt-1">
            <Button asChild>
              <Link href={routes.merchantOnboarding}>
                Sumá tu comercio
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </ScrollReveal>
      </div>

      <ParallaxFrame
        strength={8}
        className="relative min-h-72 border-t-2 border-ink lg:min-h-[26rem] lg:border-t-0 lg:border-l-2"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- Fotografía editorial en public/images/editorial */}
        <img
          {...editorialImage('merchant-kitchen')}
          sizes="(min-width: 1024px) 50vw, 100vw"
          width={1344}
          height={756}
          alt="Barra de cafetería y bistró de barrio con café recién servido y medialunas"
          loading="lazy"
          decoding="async"
          className="size-full object-cover"
        />
      </ParallaxFrame>
    </section>
  );
}
