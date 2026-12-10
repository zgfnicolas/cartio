import type { MerchantCard as MerchantCardData } from '@cartio/shared';
import { MapPin, Star } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  MERCHANT_TYPE_LABELS,
  formatPriceRange,
  formatPriceRangeLabel,
} from '@/lib/merchant-labels';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';
import { merchantPath } from '@/lib/routes';

export type MerchantCardProps = {
  merchant: MerchantCardData;
  /** Las primeras tarjetas cargan la imagen de inmediato; el resto de forma diferida. */
  priority?: boolean;
  favoriteAction?: ReactNode;
  distanceMeters?: number | undefined;
};

export function MerchantCard({
  merchant,
  priority = false,
  favoriteAction,
  distanceMeters,
}: MerchantCardProps) {
  const imageUrl = merchant.coverUrl ?? merchant.logoUrl;
  // RN-14: la Puntuación es visible desde 3 reseñas; antes figura como "Nuevo".
  const scoreFormatted =
    !merchant.isNew && merchant.averageScore !== null
      ? merchant.averageScore.toFixed(1).replace('.', ',')
      : null;

  return (
    <Card interactive className="relative overflow-hidden p-0">
      <Link
        href={merchantPath(merchant.slug)}
        className="group flex flex-1 flex-col gap-4 focus-visible:-outline-offset-4"
      >
        <div className="relative aspect-16/9 w-full overflow-hidden border-b-2 border-ink bg-sunken">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt=""
              loading={priority ? 'eager' : 'lazy'}
              decoding="async"
              className="size-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex size-full items-center justify-center font-display text-3xl font-extrabold text-ink-muted"
            >
              {merchant.name.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="absolute top-2 left-2 flex flex-wrap gap-1.5">
            <Badge variant={merchant.openNow ? 'open' : 'closed'}>
              {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
            </Badge>
          </div>
        </div>

        <div className="flex flex-1 flex-col gap-3 p-4">
          <CardHeader className="gap-1.5">
            <div className="flex items-start justify-between gap-2">
              <CardTitle as="h2" className="text-lg leading-snug">
                {merchant.name}
              </CardTitle>
              <span
                aria-label={formatPriceRangeLabel(merchant.priceRange)}
                className="shrink-0 font-mono text-sm font-bold text-ink"
              >
                {formatPriceRange(merchant.priceRange)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="default">{MERCHANT_TYPE_LABELS[merchant.typeSlug]}</Badge>
              {scoreFormatted !== null ? (
                <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-ink">
                  <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
                  <span>{scoreFormatted}</span>
                  <span className="font-normal text-ink-muted">({merchant.reviewCount})</span>
                </span>
              ) : (
                <Badge variant="tag">Nuevo</Badge>
              )}
            </div>
          </CardHeader>

          <CardDescription className="mt-auto flex items-center gap-1.5 text-xs">
            <MapPin aria-hidden="true" className="size-3.5 shrink-0" />
            <span className="min-w-0 truncate">{merchant.address}</span>
            {distanceMeters !== undefined && (
              <>
                <span aria-hidden="true" className="shrink-0 text-ink-muted">
                  ·
                </span>
                <span className="shrink-0 font-mono text-xs font-semibold text-ink-muted tabular-nums">
                  <span aria-hidden="true">{formatDistance(distanceMeters)}</span>
                  <span className="sr-only">{formatDistanceAriaLabel(distanceMeters)}</span>
                </span>
              </>
            )}
          </CardDescription>
        </div>
      </Link>
      {favoriteAction && <div className="absolute top-2 right-2 z-10">{favoriteAction}</div>}
    </Card>
  );
}
