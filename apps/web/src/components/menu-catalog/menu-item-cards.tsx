'use client';

import type { PublicMenuItemCard } from '@cartio/shared';
import { BadgePlus, Gift, Star, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_LABELS,
  formatPriceArs,
  formatScore,
} from '@/lib/merchant-profile/format';
import { merchantPath } from '@/lib/routes';
import { cn } from '@/lib/utils';

export type MenuItemCardProps = {
  item: PublicMenuItemCard;
  /** Nivel del título según dónde esté la tarjeta. */
  titleAs?: 'h2' | 'h4';
};

// RN-14: "Nuevo" hasta las 3 reseñas. RN-41: "Abierto ahora" lo calcula la API.
function MenuItemScore({ item }: { item: PublicMenuItemCard }) {
  if (item.isNew || item.averageScore === null) {
    return (
      <Badge variant="tag">
        <BadgePlus aria-hidden="true" />
        Nuevo
      </Badge>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-sm border-2 border-ink bg-paper px-2 py-0.5 font-mono text-xs font-bold text-ink">
      <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
      <span>
        <span className="sr-only">Puntuación </span>
        {formatScore(item.averageScore)}
      </span>
      <span className="font-sans font-normal text-ink-muted">({item.reviewCount})</span>
    </span>
  );
}

export function FeaturedMenuItemCard({ item, titleAs: Title = 'h2' }: MenuItemCardProps) {
  return (
    <Card
      interactive
      className="h-full overflow-hidden p-0 shadow-lg lg:row-span-2 lg:flex lg:flex-col"
    >
      <Link
        href={`${merchantPath(item.merchant.slug)}#plato-${item.id}`}
        className="flex flex-1 flex-col rounded-md focus-visible:-outline-offset-4"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden border-b-2 border-ink bg-sunken lg:aspect-auto lg:min-h-64 lg:flex-1">
          {item.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Fotos de productos desde Supabase Storage
            <img
              src={item.photoUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex size-full flex-col items-center justify-center gap-2 text-ink-muted"
            >
              <UtensilsCrossed className="size-10" />
              <span className="font-mono text-xs font-semibold">Sin foto cargada</span>
            </div>
          )}
          <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
            <Badge variant={item.merchant.openNow ? 'open' : 'closed'}>
              {item.merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
            </Badge>
            <MenuItemScore item={item} />
          </div>
          <div className="absolute right-3 bottom-3 rounded-sm border-2 border-ink bg-paper px-3 py-1 font-mono text-lg font-bold text-ink shadow-sm">
            {formatPriceArs(item.priceCents)}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-semibold text-ink-muted">
              {item.merchant.name} · {item.categoryName}
            </span>
            {item.merchant.featuredReward && (
              <Badge variant="reward">
                <Gift aria-hidden="true" />
                {item.merchant.featuredReward.stampCost} sellos
              </Badge>
            )}
          </div>
          <Title className="font-display text-2xl leading-tight font-extrabold text-ink">
            {item.name}
          </Title>
          {item.description && (
            <p className="line-clamp-2 text-sm text-ink-muted">{item.description}</p>
          )}
          {item.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {item.tags.map((tag) => (
                <Badge key={tag} variant="tag">
                  {MENU_ITEM_TAG_LABELS[tag]}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </Link>
    </Card>
  );
}

export function CompactMenuItemCard({ item, titleAs: Title = 'h2' }: MenuItemCardProps) {
  return (
    <Card interactive className="h-full p-0">
      <Link
        href={`${merchantPath(item.merchant.slug)}#plato-${item.id}`}
        className="flex flex-1 items-start gap-3 rounded-md p-3.5 focus-visible:-outline-offset-4"
      >
        <div className="size-20 shrink-0 overflow-hidden rounded-sm border-2 border-ink bg-sunken sm:size-22">
          {item.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- Fotos de productos desde Supabase Storage
            <img
              src={item.photoUrl}
              alt=""
              loading="lazy"
              decoding="async"
              className="size-full object-cover"
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex size-full items-center justify-center text-ink-muted"
            >
              <UtensilsCrossed className="size-5" />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <Title className="line-clamp-1 font-display text-base font-bold text-ink">
            {item.name}
          </Title>
          <p className="truncate text-xs text-ink-muted">
            {item.merchant.name} · {MERCHANT_TYPE_LABELS[item.merchant.typeSlug]}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <MenuItemScore item={item} />
            {item.tags.slice(0, 1).map((tag) => (
              <Badge key={tag} variant="tag">
                {MENU_ITEM_TAG_LABELS[tag]}
              </Badge>
            ))}
          </div>
          <div className="mt-auto flex items-center justify-between gap-2 pt-1">
            <span className="font-mono text-sm font-bold text-ink tabular-nums">
              {formatPriceArs(item.priceCents)}
            </span>
            <span
              className={cn(
                'font-sans text-xs font-medium',
                item.merchant.openNow ? 'text-success' : 'text-ink-muted',
              )}
            >
              {item.merchant.openNow ? 'Abierto' : 'Cerrado'}
            </span>
          </div>
        </div>
      </Link>
    </Card>
  );
}
