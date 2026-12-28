'use client';

import type { MerchantCard } from '@cartio/shared';
import { ArrowRight, BadgePlus, Gift, RotateCcw, Stamp, Star } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { MerchantLogo } from '@/components/merchants/merchant-logo';
import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { SectionBand } from '@/components/ui/section-band';
import { MERCHANT_TYPE_LABELS, formatScore } from '@/lib/merchant-profile/format';
import { merchantPath } from '@/lib/routes';
import { cn } from '@/lib/utils';

const TOTAL_SLOTS = 5;

export type StampAndPodiumBandProps = {
  topMerchants: readonly MerchantCard[];
  isLoadingMerchants: boolean;
  isError?: boolean | undefined;
  onRetry?: (() => void) | undefined;
};

/**
 * Banda oscura editorial (`ink`) en dos columnas:
 * - Izquierda: simulador táctil interactivo "Estampá tu cartón" (claramente rotulado como ejemplo).
 * - Derecha: podio top 3 real con sellos canjeados y mejores reseñas positivas (`stampsPodium`).
 */
export function StampAndPodiumBand({
  topMerchants,
  isLoadingMerchants,
  isError = false,
  onRetry,
}: StampAndPodiumBandProps) {
  const [stamps, setStamps] = useState(3);
  const [lastStampedIndex, setLastStampedIndex] = useState<number | null>(null);
  const complete = stamps >= TOTAL_SLOTS;

  const handleStamp = () => {
    if (complete) {
      setStamps(0);
      setLastStampedIndex(null);
      return;
    }
    const next = stamps + 1;
    setStamps(next);
    setLastStampedIndex(next - 1);
  };

  const podium = topMerchants.slice(0, 3);

  return (
    <SectionBand tone="ink" className="border-b-2 border-ink">
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)] lg:items-start lg:gap-10">
        {/* Columna izquierda: Simulador interactivo de cartón */}
        <ScrollReveal className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-cream sm:text-4xl">
              Juntá sellos en cada visita
            </h2>
            <p className="max-w-[52ch] text-sm text-cream/85 sm:text-base">
              Escaneás el QR al pagar y el cartón se llena solo. Probá cómo se siente sumar tu
              próxima recompensa.
            </p>
          </div>

          <div className="flex flex-col gap-4 rounded-lg border-3 border-cream bg-cream p-5 text-ink shadow-[6px_6px_0_0_var(--color-lime)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-0.5">
                <span className="font-display text-lg font-extrabold">Café de barrio</span>
                <span className="font-mono text-xs font-semibold text-ink-muted">
                  Ejemplo interactivo
                </span>
              </div>
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element -- Ilustración editorial en public/images/editorial */}
                <img
                  src="/images/editorial/stamp-craft.jpg"
                  alt=""
                  width={52}
                  height={52}
                  loading="eager"
                  decoding="sync"
                  className="size-13 rounded-md border-2 border-ink object-cover"
                />
                <span className="font-mono text-lg font-bold tabular-nums">
                  {stamps}/{TOTAL_SLOTS}
                </span>
              </div>
            </div>

            <div
              role="img"
              aria-label={`Cartón interactivo de ejemplo: ${stamps} de ${TOTAL_SLOTS} sellos`}
              className="grid grid-cols-5 gap-2.5"
            >
              {Array.from({ length: TOTAL_SLOTS }, (_, index) => {
                const filled = index < stamps;
                const isGift = index === TOTAL_SLOTS - 1;
                const animate = lastStampedIndex === index;
                return (
                  <div
                    key={index}
                    className={cn(
                      'flex aspect-square items-center justify-center rounded-md border-2 transition-colors',
                      filled
                        ? 'border-ink bg-lime text-ink shadow-sm'
                        : 'border-dashed border-ink bg-sunken text-ink-muted',
                      animate && 'cartio-stamp-pop',
                    )}
                  >
                    {isGift ? (
                      <Gift aria-hidden="true" className="size-6" />
                    ) : (
                      <Stamp aria-hidden="true" className="size-6" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <Badge variant={complete ? 'reward' : 'tag'}>
                <Gift aria-hidden="true" />
                {complete
                  ? 'Recompensa lista · Café gratis'
                  : `${TOTAL_SLOTS} sellos · Café gratis`}
              </Badge>

              <button
                type="button"
                onClick={handleStamp}
                className="inline-flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-ink px-4 font-sans text-sm font-bold text-cream shadow-sm transition-[transform,box-shadow] duration-120 hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0.5 active:translate-y-0.5 active:shadow-none"
              >
                {complete ? (
                  <>
                    <RotateCcw aria-hidden="true" className="size-4" />
                    Reiniciar ejemplo
                  </>
                ) : (
                  <>
                    <Stamp aria-hidden="true" className="size-4" />
                    Estampar sello de prueba
                  </>
                )}
              </button>
            </div>
          </div>
        </ScrollReveal>

        {/* Columna derecha: Podio top 3 mejor puntuados (datos reales del listado) */}
        <ScrollReveal delay={0.08} className="flex flex-col gap-5">
          <div className="flex items-end justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <h2 className="font-display text-3xl font-extrabold tracking-tight text-cream sm:text-4xl">
                Mejor puntuados
              </h2>
              <p className="text-sm text-cream/85 sm:text-base">
                Comercios con mejores reseñas positivas y sellos canjeados.
              </p>
            </div>
            <a
              href="#explorar"
              className="hidden min-h-11 shrink-0 items-center gap-1 font-sans text-sm font-bold text-lime underline underline-offset-4 hover:text-orange sm:inline-flex"
            >
              Ver todos
              <ArrowRight aria-hidden="true" className="size-4" />
            </a>
          </div>

          {isLoadingMerchants && podium.length === 0 ? (
            <div role="status" aria-busy="true" className="flex flex-col gap-3">
              <span className="sr-only">Cargando mejor puntuados…</span>
              {[1, 2, 3].map((slot) => (
                <div key={slot} className="h-24 rounded-lg border-2 border-cream/20 bg-cream/10" />
              ))}
            </div>
          ) : isError && podium.length === 0 ? (
            <div
              role="alert"
              className="flex flex-col items-start gap-3 rounded-lg border-2 border-cream/40 bg-cream/10 p-6 text-sm text-cream"
            >
              <p className="font-display text-base font-bold">
                No pudimos cargar los comercios destacados
              </p>
              <p className="text-cream/85">Probá de nuevo en un momento.</p>
              {onRetry && (
                <Button variant="secondary" onClick={onRetry}>
                  Reintentar
                </Button>
              )}
            </div>
          ) : podium.length === 0 ? (
            <div className="rounded-lg border-2 border-cream/30 bg-cream/5 p-6 text-sm text-cream/85">
              Cuando los comercios entreguen canjes de sellos aparecerán aquí con sus reseñas
              verificadas.
            </div>
          ) : (
            <ol className="flex flex-col gap-3">
              {podium.map((merchant, index) => {
                const scoreFormatted =
                  !merchant.isNew && merchant.averageScore !== null
                    ? formatScore(merchant.averageScore)
                    : null;
                return (
                  <li key={merchant.id}>
                    <Link
                      href={merchantPath(merchant.slug)}
                      className="group flex items-center gap-4 rounded-lg border-2 border-cream bg-cream/5 p-4 text-cream transition-[transform,box-shadow,background-color] duration-150 hover:-translate-x-0.5 hover:-translate-y-0.5 hover:bg-cream hover:text-ink hover:shadow-[5px_5px_0_0_var(--color-orange)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
                    >
                      <span className="w-10 shrink-0 font-mono text-2xl font-bold text-orange tabular-nums sm:text-3xl">
                        0{index + 1}
                      </span>
                      <MerchantLogo merchant={merchant} priority={index === 0} />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate font-display text-lg font-extrabold">
                          {merchant.name}
                        </span>
                        <span className="truncate text-xs text-cream/80 group-hover:text-ink-muted">
                          {MERCHANT_TYPE_LABELS[merchant.typeSlug]} ·{' '}
                          {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
                        </span>
                        {merchant.featuredReward && (
                          <span className="mt-1 inline-flex w-fit items-center gap-1 rounded-sm border border-ink bg-lime px-2 py-0.5 font-sans text-xs font-semibold text-ink">
                            <Gift aria-hidden="true" className="size-3" />
                            {merchant.featuredReward.stampCost} sellos ·{' '}
                            {merchant.featuredReward.name}
                          </span>
                        )}
                      </div>
                      <div className="shrink-0">
                        {scoreFormatted !== null ? (
                          <span className="inline-flex items-center gap-1 rounded-sm border-2 border-ink bg-paper px-2.5 py-1 font-mono text-sm font-bold text-ink">
                            <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
                            {scoreFormatted}
                          </span>
                        ) : (
                          <Badge variant="tag">
                            <BadgePlus aria-hidden="true" />
                            Nuevo
                          </Badge>
                        )}
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </ScrollReveal>
      </div>
    </SectionBand>
  );
}
