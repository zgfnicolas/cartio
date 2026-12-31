'use client';

import type { MenuItemCatalogSort } from '@cartio/shared';
import { UtensilsCrossed } from 'lucide-react';

import {
  CompactMenuItemCard,
  FeaturedMenuItemCard,
} from '@/components/menu-catalog/menu-item-cards';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import type { MerchantTypeOption } from '@/lib/merchant-labels';
import type { MenuItemCatalogFilters } from '@/lib/menu/filters';
import { useMenuItemsCatalog } from '@/lib/menu/use-menu-items-catalog';

import { MenuItemFiltersBar } from './menu-item-filters-bar';
import { MENU_ITEM_SORT_OPTIONS } from './menu-item-filters-sheet';

export type MenuItemShowcaseSectionProps = {
  filters: MenuItemCatalogFilters;
  onFiltersChange: (next: MenuItemCatalogFilters) => void;
  /** Categorías de comercios desde la BD (con fallback estático). */
  categories?: readonly MerchantTypeOption[] | undefined;
};

/**
 * Catálogo público de platos (`GET /api/v1/menu-items`) con la barra y la hoja de filtros
 * estandarizadas (`MenuItemFiltersBar`). Es el contenido de `/platos`.
 */
export function MenuItemShowcaseSection({
  filters,
  onFiltersChange,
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

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="Platos"
        description="Platos disponibles en los comercios activos, con precio real y puntaje de reseñas verificadas."
        actions={sortSelect}
      />

      <div className="flex flex-col gap-3">
        <MenuItemFiltersBar filters={filters} onChange={onFiltersChange} categories={categories} />
        {!query.isPending && items.length > 0 && (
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
                {query.isFetchingNextPage ? 'Cargando más…' : 'Cargar más'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
