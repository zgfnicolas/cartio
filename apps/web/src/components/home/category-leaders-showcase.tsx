'use client';

import { ArrowRight, BadgePlus, Gift, Pause, Play, Star } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { MerchantLogo, merchantInitials } from '@/components/merchants/merchant-logo';
import { ParallaxFrame } from '@/components/motion/parallax-frame';
import { Badge } from '@/components/ui/badge';
import { MERCHANT_TYPE_ICONS } from '@/lib/merchant-labels';
import { formatScore } from '@/lib/merchant-profile/format';
import { useMerchantCategoryLeaders } from '@/lib/merchants/use-merchant-category-leaders';
import { merchantPath } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { editorialImage, type EditorialImageName } from '@/lib/images/editorial';

const ROTATION_INTERVAL_MS = 5500;

export type CategoryLeadersShowcaseProps = {
  fallbackImage?: EditorialImageName | undefined;
  fallbackCaption?: string | undefined;
  fallbackDetail?: string | undefined;
  compact?: boolean | undefined;
};

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/**
 * Vitrina dinámica con el mejor comercio abierto ahora de cada categoría disponible en la BD.
 * Muestra la portada real (`merchant.coverUrl`) y permite alternar por categoría o pausar.
 */
export function CategoryLeadersShowcase({
  fallbackImage = 'hero-feast',
  fallbackCaption = 'Menús y sellos en un solo lugar',
  fallbackDetail = 'Explorá comercios abiertos, portadas reales y recompensas con QR.',
  compact = false,
}: CategoryLeadersShowcaseProps) {
  const { data, isPending } = useMerchantCategoryLeaders();
  const leaders = data?.leaders ?? [];
  const [activeIndex, setActiveIndex] = useState(0);
  const [pausedByUser, setPausedByUser] = useState(false);
  const [hoveredOrFocused, setHoveredOrFocused] = useState(false);

  const safeIndex = leaders.length > 0 ? activeIndex % leaders.length : 0;
  const activeLeader = leaders[safeIndex];
  const canRotate = leaders.length > 1;
  const autoPlay = canRotate && !pausedByUser && !hoveredOrFocused;

  useEffect(() => {
    if (!autoPlay || prefersReducedMotion()) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % leaders.length);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [autoPlay, leaders.length]);

  if (isPending && leaders.length === 0) {
    return (
      <div
        role="status"
        aria-busy="true"
        className={cn('w-full', compact ? 'max-w-md' : 'max-w-xl')}
      >
        <span className="sr-only">Cargando ganadores por categoría…</span>
        <div className="rounded-lg border-3 border-cream bg-cream p-2 shadow-[6px_6px_0_0_var(--color-orange)]">
          <div className="aspect-[4/3] rounded-md border-2 border-ink bg-sunken" />
          <div className="mt-2 h-24 rounded-md border-2 border-ink bg-paper" />
        </div>
      </div>
    );
  }

  if (!activeLeader) {
    return (
      <div className={cn('w-full', compact ? 'max-w-md' : 'max-w-xl')}>
        <div className="rounded-lg border-3 border-cream bg-cream p-2 shadow-[6px_6px_0_0_var(--color-orange)]">
          <ParallaxFrame strength={8} className="aspect-[4/3] rounded-md border-2 border-ink">
            {/* eslint-disable-next-line @next/next/no-img-element -- Imagen editorial estática de respaldo */}
            <img
              {...editorialImage(fallbackImage)}
              sizes="(min-width: 1024px) 560px, 100vw"
              alt=""
              loading="eager"
              decoding="sync"
              className="size-full object-cover"
            />
          </ParallaxFrame>
          <div className="mt-2 rounded-md border-2 border-ink bg-paper p-3.5 text-ink">
            <p className="font-display text-lg leading-snug font-extrabold">{fallbackCaption}</p>
            <p className="mt-1 font-sans text-xs text-ink-muted">{fallbackDetail}</p>
          </div>
        </div>
      </div>
    );
  }

  const { category, merchant } = activeLeader;
  const CategoryIcon = MERCHANT_TYPE_ICONS[category.slug];
  const scoreFormatted =
    !merchant.isNew && merchant.averageScore !== null ? formatScore(merchant.averageScore) : null;

  return (
    <div
      className={cn('flex w-full flex-col gap-3', compact ? 'max-w-md' : 'max-w-xl')}
      onMouseEnter={() => setHoveredOrFocused(true)}
      onMouseLeave={() => setHoveredOrFocused(false)}
      onFocus={() => setHoveredOrFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setHoveredOrFocused(false);
        }
      }}
    >
      {/* Barra superior: indicador vivo + pausa */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-cream">
        <span className="inline-flex items-center gap-2 font-mono text-xs font-bold text-cream">
          <span
            aria-hidden="true"
            className="cartio-pulse-dot size-2.5 shrink-0 rounded-full bg-lime"
          />
          Mejor abierto por categoría · {leaders.length}{' '}
          {leaders.length === 1 ? 'categoría' : 'categorías'}
        </span>

        {canRotate && (
          <button
            type="button"
            onClick={() => setPausedByUser((prev) => !prev)}
            className="inline-flex min-h-11 items-center gap-1 rounded-sm border-2 border-cream/40 bg-transparent px-2.5 font-sans text-xs font-semibold text-cream transition-colors hover:border-cream hover:bg-cream/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime"
          >
            {pausedByUser ? (
              <>
                <Play aria-hidden="true" className="size-3.5" />
                Reanudar
              </>
            ) : (
              <>
                <Pause aria-hidden="true" className="size-3.5" />
                Pausar
              </>
            )}
          </button>
        )}
      </div>

      {/* Marco principal con portada real del ganador */}
      <div className="rounded-lg border-3 border-cream bg-cream p-2 shadow-[6px_6px_0_0_var(--color-orange)]">
        <Link
          href={merchantPath(merchant.slug)}
          className="group relative block aspect-[4/3] overflow-hidden rounded-md border-2 border-ink bg-sunken focus-visible:-outline-offset-4"
        >
          <ParallaxFrame strength={8} className="size-full">
            {merchant.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- Portada dinámica del comercio desde Supabase Storage
              <img
                key={`${merchant.id}-${merchant.coverUrl}`}
                src={merchant.coverUrl}
                alt={`Portada de ${merchant.name}`}
                loading="eager"
                decoding="sync"
                className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div
                aria-hidden="true"
                className="flex size-full flex-col items-center justify-center gap-2 bg-ink px-6 text-center text-cream"
              >
                <span className="font-display text-6xl leading-none font-extrabold tracking-tight text-orange sm:text-7xl">
                  {merchantInitials(merchant.name)}
                </span>
                <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-cream/85">
                  <CategoryIcon aria-hidden="true" className="size-3.5" />
                  {merchant.name}
                </span>
              </div>
            )}
          </ParallaxFrame>

          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 rounded-sm border-2 border-ink bg-paper px-2.5 py-1 font-display text-xs font-extrabold text-ink shadow-sm">
            <CategoryIcon aria-hidden="true" className="size-3.5" />
            Mejor en {category.name}
          </span>
        </Link>

        {/* Ficha del ganador (enlace "Ver menú" a la izquierda para evitar choque con "Preguntar") */}
        <div className="mt-2 flex flex-col gap-2.5 rounded-md border-2 border-ink bg-paper p-3 text-ink">
          <Link
            href={merchantPath(merchant.slug)}
            className="flex min-w-0 items-center gap-3 rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          >
            <MerchantLogo merchant={merchant} priority={safeIndex === 0} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="truncate font-display text-base leading-tight font-extrabold">
                {merchant.name}
              </span>
              <span className="truncate font-sans text-xs text-ink-muted">
                {category.name} · {merchant.address}
              </span>
            </div>
            {scoreFormatted !== null ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-sm border-2 border-ink bg-cream px-2 py-1 font-mono text-xs font-bold text-ink">
                <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
                {scoreFormatted}
                <span className="font-sans font-normal text-ink-muted">
                  ({merchant.reviewCount})
                </span>
              </span>
            ) : (
              <Badge variant="tag" className="shrink-0">
                <BadgePlus aria-hidden="true" />
                Nuevo
              </Badge>
            )}
          </Link>

          <div className="flex flex-wrap items-center gap-2 border-t border-line-muted pt-2">
            <Badge variant="open">Abierto ahora</Badge>
            {merchant.featuredReward && (
              <Badge variant="reward">
                <Gift aria-hidden="true" />
                {merchant.featuredReward.stampCost} sellos
              </Badge>
            )}
            <Link
              href={merchantPath(merchant.slug)}
              className="inline-flex min-h-11 items-center gap-1 font-sans text-xs font-bold text-blue underline underline-offset-4"
            >
              Ver menú
              <ArrowRight aria-hidden="true" className="size-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Selector por categorías disponibles en la BD */}
      {leaders.length > 1 && (
        <div
          role="group"
          aria-label="Elegir categoría"
          className="flex flex-wrap items-center gap-1.5"
        >
          {leaders.map((leader, index) => {
            const Icon = MERCHANT_TYPE_ICONS[leader.category.slug];
            const selected = index === safeIndex;
            return (
              <button
                key={leader.category.slug}
                type="button"
                aria-current={selected ? 'true' : undefined}
                onClick={() => setActiveIndex(index)}
                className={cn(
                  'inline-flex min-h-11 items-center gap-1.5 rounded-sm border-2 px-2.5 font-sans text-xs font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime',
                  selected
                    ? 'border-cream bg-orange text-ink'
                    : 'border-cream/35 bg-cream/10 text-cream hover:border-cream hover:bg-cream/20',
                )}
              >
                <Icon aria-hidden="true" className="size-3.5 shrink-0" />
                {leader.category.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
