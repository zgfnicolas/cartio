import type { MerchantCard as MerchantCardData } from '@cartio/shared';
import { BadgePlus, Gift, MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  MERCHANT_TYPE_LABELS,
  formatPriceRange,
  formatPriceRangeLabel,
  PRICE_RANGE_REFERENCES,
} from '@/lib/merchant-labels';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';
import { merchantPath } from '@/lib/routes';

import { MerchantLogo } from './merchant-logo';

export type MerchantCardProps = {
  merchant: MerchantCardData;
  /** Las primeras tarjetas cargan el logo de inmediato; el resto de forma diferida. */
  priority?: boolean;
  favoriteAction?: ReactNode;
  distanceMeters?: number | undefined;
  /** Resalta la tarjeta cuando el comercio está elegido en el mapa (`09-descubrir-desktop`). */
  selected?: boolean | undefined;
  /** Nivel del título dentro del contexto de la página (en la landing va debajo de `h2`). */
  titleAs?: 'h2' | 'h3';
};

/** Separador "·" entre datos de una misma línea; decorativo. */
function Dot() {
  return (
    <span aria-hidden="true" className="shrink-0">
      ·
    </span>
  );
}

// Tarjeta baja del listado (docs/screens.md › Tarjeta de comercio): sin portada, con el logo o las
// iniciales, "Tipo · distancia · $$", la dirección, el horario y, abajo de una línea, la
// Puntuación o "Nuevo".
export function MerchantCard({
  merchant,
  priority = false,
  favoriteAction,
  distanceMeters,
  selected = false,
  titleAs = 'h2',
}: MerchantCardProps) {
  // RN-14: la Puntuación es visible desde 3 reseñas; antes figura como "Nuevo".
  const scoreFormatted =
    !merchant.isNew && merchant.averageScore !== null
      ? merchant.averageScore.toFixed(1).replace('.', ',')
      : null;

  return (
    <Card
      interactive
      className={cn('relative h-full p-0', selected && 'border-blue ring-2 ring-blue')}
    >
      <Link
        href={merchantPath(merchant.slug)}
        className="flex flex-1 flex-col gap-3 rounded-md p-4 focus-visible:-outline-offset-4"
      >
        {/* `pr-10`: deja lugar al corazón, que va en la esquina. */}
        <div className="flex items-start gap-3 pr-10">
          <MerchantLogo merchant={merchant} priority={priority} />
          <div className="flex min-w-0 flex-col gap-1">
            <CardTitle as={titleAs} className="line-clamp-2 text-lg leading-snug">
              {merchant.name}
            </CardTitle>
            <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-ink-muted">
              <span>{MERCHANT_TYPE_LABELS[merchant.typeSlug]}</span>
              {distanceMeters !== undefined && (
                <>
                  <Dot />
                  <span className="font-mono text-xs font-semibold tabular-nums">
                    <span aria-hidden="true">{formatDistance(distanceMeters)}</span>
                    <span className="sr-only">{formatDistanceAriaLabel(distanceMeters)}</span>
                  </span>
                </>
              )}
              <Dot />
              <span>
                <span aria-hidden="true">
                  <span className="font-mono text-xs font-bold text-ink">
                    {formatPriceRange(merchant.priceRange)}
                  </span>{' '}
                  {PRICE_RANGE_REFERENCES[merchant.priceRange]} por persona
                </span>
                <span className="sr-only">{formatPriceRangeLabel(merchant.priceRange)}</span>
              </span>
            </p>
            <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-muted">
              <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
              <span className="min-w-0 truncate">{merchant.address}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <Badge variant={merchant.openNow ? 'open' : 'closed'}>
            {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
          </Badge>
          {merchant.featuredReward && (
            <Badge variant="reward" className="max-w-full">
              <Gift aria-hidden="true" />
              <span className="truncate">
                {merchant.featuredReward.stampCost}{' '}
                {merchant.featuredReward.stampCost === 1 ? 'sello' : 'sellos'} ·{' '}
                {merchant.featuredReward.name}
              </span>
            </Badge>
          )}
        </div>

        <div className="mt-auto flex items-center border-t-2 border-line-muted pt-3">
          {scoreFormatted !== null ? (
            <span className="inline-flex items-center gap-1 font-sans text-sm font-semibold text-ink">
              <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
              <span>
                <span className="sr-only">Puntuación </span>
                {scoreFormatted}
              </span>
              <span className="font-normal text-ink-muted">
                ({merchant.reviewCount}
                <span className="sr-only"> reseñas</span>)
              </span>
            </span>
          ) : (
            <Badge variant="tag">
              <BadgePlus aria-hidden="true" />
              Nuevo
            </Badge>
          )}
        </div>
      </Link>
      {favoriteAction && <div className="absolute top-2 right-2 z-10">{favoriteAction}</div>}
    </Card>
  );
}
