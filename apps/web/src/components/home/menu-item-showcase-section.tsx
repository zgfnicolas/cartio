'use client';

import type { MenuItemCatalogSort, PublicMenuItemCard } from '@cartio/shared';
import { BadgePlus, Gift, Star, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';

import { ScrollReveal } from '@/components/motion/scroll-reveal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { SectionBand } from '@/components/ui/section-band';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import {
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_LABELS,
  formatPriceArs,
  formatScore,
} from '@/lib/merchant-profile/format';
import type { MerchantTypeOption } from '@/lib/merchant-labels';
import {
  useMenuItemsCatalog,
  type MenuItemCatalogFilters,
} from '@/lib/menu/use-menu-items-catalog';
import { merchantPath } from '@/lib/routes';
import { cn } from '@/lib/utils';

import { MenuItemFiltersBar } from './menu-item-filters-bar';
import { MENU_ITEM_SORT_OPTIONS } from './menu-item-filters-sheet';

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

function FeaturedMenuItemCard({ item }: { item: PublicMenuItemCard }) {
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
          <h3 className="font-display text-2xl leading-tight font-extrabold text-ink">
            {item.name}
          </h3>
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

function CompactMenuItemCard({ item }: { item: PublicMenuItemCard }) {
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
          <h3 className="line-clamp-1 font-display text-base font-bold text-ink">{item.name}</h3>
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

export type MenuItemShowcaseSectionProps = {
  id?: string;
  filters: MenuItemCatalogFilters;
  onFiltersChange: (next: MenuItemCatalogFilters) => void;
  /** Cuando vive dentro de `DiscoveryHubSection`, omite `SectionBand` y `PageHeader`. */
  embedded?: boolean;
  /** Categorías de comercios desde la BD (con fallback estático). */
  categories?: readonly MerchantTypeOption[] | undefined;
};

/**
 * Vitrina asimétrica de platos reales del catálogo público (`GET /api/v1/menu-items`)
 * con la barra y hoja de filtros estandarizadas (`MenuItemFiltersBar`).
 */
export function MenuItemShowcaseSection({
  id = 'platos',
  filters,
  onFiltersChange,
  embedded = false,
  categories,
}: MenuItemShowcaseSectionProps) {
  const query = useMenuItemsCatalog(filters);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const hasFilters = Boolean(
    filters.q ||
    filters.merchantType ||
    filters.tag ||
    filters.maxPriceCents !== undefined ||
    filters.openNow ||
    (filters.sort && filters.sort !== 'score'),
  );

  const [featured, ...rest] = items;

  const sortSelect = (
    <div className="flex items-center gap-2">
      <label htmlFor="menu-catalog-sort" className="sr-only">
        Ordenar platos
      </label>
      <select
        id="menu-catalog-sort"
        value={filters.sort ?? 'score'}
        onChange={(event) => {
          const value = event.target.value as MenuItemCatalogSort;
          onFiltersChange({ ...filters, sort: value });
        }}
        className="min-h-11 rounded-md border-2 border-ink bg-paper px-3 font-sans text-sm font-semibold text-ink shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
      >
        {MENU_ITEM_SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );

  const content = (
    <div className="flex flex-col gap-5">
      {!embedded && (
        <ScrollReveal>
          <PageHeader
            headingLevel={2}
            title="Platos de la ciudad"
            description="Explorá platos disponibles ahora mismo en los comercios activos, con precio real y puntaje de reseñas verificadas."
            actions={sortSelect}
          />
        </ScrollReveal>
      )}

      <div className="flex flex-col gap-3">
        <MenuItemFiltersBar filters={filters} onChange={onFiltersChange} categories={categories} />
        {embedded && !query.isPending && items.length > 0 && (
          <p className="text-xs text-ink-muted">
            {`${query.hasNextPage ? 'Más de ' : ''}${items.length} ${items.length === 1 ? 'plato' : 'platos'} · ordenados por ${MENU_ITEM_SORT_OPTIONS.find((option) => option.value === (filters.sort ?? 'score'))?.label.toLowerCase() ?? 'mejor puntuados'}`}
          </p>
        )}
      </div>

      {query.isPending ? (
        <div
          role="status"
          aria-busy="true"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
        >
          <span className="sr-only">Cargando platos…</span>
          <Skeleton className="h-56 sm:col-span-2 lg:col-span-1 lg:row-span-2 lg:h-72" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : query.isError && items.length === 0 ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar los platos</p>
          <p className="text-sm text-ink-muted">
            {query.error instanceof ApiError
              ? query.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<UtensilsCrossed />}
          title="No encontramos platos con esos filtros"
          action={
            hasFilters ? (
              <Button onClick={() => onFiltersChange({ sort: 'score' })}>Limpiar filtros</Button>
            ) : undefined
          }
        >
          Probá quitando alguna etiqueta o buscando otro nombre de plato.
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-5">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            {featured && <FeaturedMenuItemCard item={featured} />}
            {rest.map((item) => (
              <CompactMenuItemCard key={item.id} item={item} />
            ))}
          </div>

          {query.hasNextPage && (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                loading={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage()}
              >
                {query.isFetchingNextPage ? 'Cargando más platos…' : 'Ver más platos'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );

  if (embedded) return content;

  return (
    <SectionBand id={id} tone="cream" className="border-b-2 border-ink">
      {content}
    </SectionBand>
  );
}
