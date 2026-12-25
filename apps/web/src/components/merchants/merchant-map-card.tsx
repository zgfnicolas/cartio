'use client';

import type { MerchantLocation, MerchantMapPin } from '@cartio/shared';
import { BadgePlus, Navigation, Star, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  formatPriceRange,
  formatPriceRangeLabel,
  MERCHANT_TYPE_LABELS,
  PRICE_RANGE_REFERENCES,
} from '@/lib/merchant-labels';
import { buildDirectionsHref, formatScore } from '@/lib/merchant-profile/format';
import { formatDistance, formatDistanceAriaLabel } from '@/lib/merchants/distance';
import { distanceMetersBetween } from '@/lib/merchants/map';
import { merchantPath } from '@/lib/routes';

import { MerchantLogo } from './merchant-logo';

export type MerchantMapCardProps = {
  pin: MerchantMapPin;
  userLocation: MerchantLocation | null;
  onClose: () => void;
};

/** Tarjeta flotante del comercio seleccionado en el mapa (`09c-mapa-mobile` / HU-03 y HU-05). */
export function MerchantMapCard({ pin, userLocation, onClose }: MerchantMapCardProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  // RNF-09: distancia aproximada calculada en memoria, sin persistir ni enviar la ubicación del usuario.
  const distanceMeters =
    userLocation !== null ? distanceMetersBetween(userLocation, pin.location) : undefined;
  // RN-14: la Puntuación es visible desde 3 reseñas; antes figura como "Nuevo".
  const hasScore = !pin.isNew && pin.averageScore !== null;

  return (
    <Card
      role="region"
      aria-label={`Detalle de ${pin.name}`}
      className="relative flex flex-col gap-3 bg-paper p-3 shadow-md"
    >
      <div className="flex items-start gap-3 pr-10">
        <MerchantLogo merchant={pin} className="size-11" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="line-clamp-1 font-display text-base font-extrabold text-ink">
            {pin.name}
          </h3>
          <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-muted">
            <span>{MERCHANT_TYPE_LABELS[pin.typeSlug]}</span>
            {distanceMeters !== undefined && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono font-semibold tabular-nums">
                  <span aria-hidden="true">{formatDistance(distanceMeters)}</span>
                  <span className="sr-only">{formatDistanceAriaLabel(distanceMeters)}</span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              <span aria-hidden="true">
                <span className="font-mono font-bold text-ink">
                  {formatPriceRange(pin.priceRange)}
                </span>{' '}
                {PRICE_RANGE_REFERENCES[pin.priceRange]} por persona
              </span>
              <span className="sr-only">{formatPriceRangeLabel(pin.priceRange)}</span>
            </span>
            <span aria-hidden="true">·</span>
            {hasScore && pin.averageScore !== null ? (
              <span className="inline-flex items-center gap-1 font-sans font-semibold text-ink">
                <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
                <span>
                  <span className="sr-only">Puntuación </span>
                  {formatScore(pin.averageScore)}
                </span>
                <span className="font-normal text-ink-muted">({pin.reviewCount})</span>
              </span>
            ) : (
              <Badge variant="tag" className="px-1.5 py-0">
                <BadgePlus aria-hidden="true" />
                Nuevo
              </Badge>
            )}
          </p>
          {/* RN-41: estado abierto/cerrado según la hora de Argentina calculada por la API. */}
          <div className="pt-0.5">
            <Badge variant={pin.openNow ? 'open' : 'closed'}>
              {pin.openNow ? 'Abierto ahora' : 'Cerrado'}
            </Badge>
          </div>
        </div>
      </div>

      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar tarjeta del comercio"
        className="absolute top-2 right-2 inline-flex size-11 items-center justify-center rounded-md text-ink hover:bg-sunken"
      >
        <X aria-hidden="true" className="size-5" />
      </button>

      <div className="flex flex-wrap items-center gap-2">
        <Button asChild variant="secondary" className="min-h-11 flex-1">
          <Link href={merchantPath(pin.slug)}>Ver ficha</Link>
        </Button>
        <Button asChild variant="blue" className="min-h-11">
          <a href={buildDirectionsHref(pin.location)} target="_blank" rel="noopener noreferrer">
            <Navigation aria-hidden="true" />
            Cómo llegar
          </a>
        </Button>
      </div>
    </Card>
  );
}
