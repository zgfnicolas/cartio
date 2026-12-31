'use client';

import { CATALOG_SEARCH_MAX_LENGTH } from '@cartio/shared';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';

import { Chip, chipVariants, RemovableChip } from '@/components/ui/chip';
import {
  DEFAULT_MERCHANT_CATEGORIES,
  MENU_ITEM_TAGS,
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_ICONS,
  type MenuItemTag,
  type MerchantTypeOption,
  type MerchantType,
} from '@/lib/merchant-labels';
import { useDebouncedSearch } from '@/lib/use-debounced-search';
import type { MenuItemCatalogFilters } from '@/lib/menu/filters';

import {
  formatMenuItemMaxPrice,
  MENU_ITEM_SORT_OPTIONS,
  MenuItemFiltersSheet,
} from './menu-item-filters-sheet';

export type MenuItemFiltersBarProps = {
  filters: MenuItemCatalogFilters;
  onChange: (next: MenuItemCatalogFilters) => void;
  categories?: readonly MerchantTypeOption[] | undefined;
};

export function countActiveMenuItemFilters(filters: MenuItemCatalogFilters): number {
  return (
    (filters.merchantType ? 1 : 0) +
    (filters.openNow ? 1 : 0) +
    (filters.maxPriceCents !== undefined ? 1 : 0) +
    (filters.tag ? 1 : 0) +
    (filters.sort && filters.sort !== 'score' ? 1 : 0)
  );
}

/**
 * Barra de filtros estandarizada para Platos: mismo lenguaje de chips horizontales y `BottomSheet`
 * que `MerchantFiltersBar`, adaptada a búsqueda por texto, precio máximo y etiquetas alimentarias,
 * leyendo las categorías desde la BD.
 */
export function MenuItemFiltersBar({
  filters,
  onChange,
  categories = DEFAULT_MERCHANT_CATEGORIES,
}: MenuItemFiltersBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const { searchText, changeSearch, commitSearch } = useDebouncedSearch(filters.q ?? '', (query) =>
    onChange({ ...filters, q: query || undefined }),
  );
  const activeCount = countActiveMenuItemFilters(filters);
  const sortLabel =
    filters.sort && filters.sort !== 'score'
      ? MENU_ITEM_SORT_OPTIONS.find((option) => option.value === filters.sort)?.label
      : undefined;

  const tagsActiveFirst = [...MENU_ITEM_TAGS].sort(
    (a, b) => Number(b === filters.tag) - Number(a === filters.tag),
  );
  const categoriesActiveFirst = [...categories].sort(
    (a, b) => Number(b.slug === filters.merchantType) - Number(a.slug === filters.merchantType),
  );

  const toggleTag = (tag: MenuItemTag) => {
    onChange({
      ...filters,
      tag: filters.tag === tag ? undefined : tag,
    });
  };

  const toggleType = (type: MerchantType) => {
    onChange({
      ...filters,
      merchantType: filters.merchantType === type ? undefined : type,
    });
  };

  return (
    <section aria-label="Filtros de platos" className="flex flex-col gap-2">
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-muted"
        />
        <input
          type="search"
          maxLength={CATALOG_SEARCH_MAX_LENGTH}
          aria-label="Filtrar platos por nombre o categoría"
          value={searchText}
          onChange={(event) => changeSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              commitSearch(searchText);
            }
          }}
          placeholder="Buscar plato o categoría (ej. milanesa, café, sin TACC)…"
          className="min-h-11 w-full rounded-md border-2 border-ink bg-paper py-2 pr-3 pl-10 text-base text-ink shadow-sm placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        />
      </div>

      <div className="-mx-4 flex snap-x scroll-px-4 items-center gap-2 overflow-x-auto px-4 py-2 mask-r-from-[calc(100%-1rem)]">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setSheetOpen(true)}
          className={chipVariants({ selected: false, className: 'snap-start' })}
        >
          <SlidersHorizontal aria-hidden="true" />
          {activeCount > 0 ? `Filtros · ${activeCount}` : 'Filtros'}
        </button>

        {sortLabel && (
          <RemovableChip
            className="snap-start"
            onClick={() => onChange({ ...filters, sort: 'score' })}
          >
            {sortLabel}
          </RemovableChip>
        )}

        {filters.maxPriceCents !== undefined && (
          <RemovableChip
            className="snap-start"
            onClick={() => onChange({ ...filters, maxPriceCents: undefined })}
          >
            {formatMenuItemMaxPrice(filters.maxPriceCents)}
          </RemovableChip>
        )}

        <Chip
          selected={filters.openNow === true}
          onClick={() => onChange({ ...filters, openNow: filters.openNow ? undefined : true })}
          className="snap-start"
        >
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
          Abierto ahora
          {filters.openNow && <X aria-hidden="true" />}
        </Chip>

        {tagsActiveFirst.map((tag) => {
          const active = filters.tag === tag;
          return (
            <Chip key={tag} selected={active} onClick={() => toggleTag(tag)} className="snap-start">
              {MENU_ITEM_TAG_LABELS[tag]}
              {active && <X aria-hidden="true" />}
            </Chip>
          );
        })}

        {categoriesActiveFirst.map((category) => {
          const active = filters.merchantType === category.slug;
          const TypeIcon = MERCHANT_TYPE_ICONS[category.slug];
          return (
            <Chip
              key={category.slug}
              selected={active}
              onClick={() => toggleType(category.slug)}
              className="snap-start"
            >
              <TypeIcon aria-hidden="true" />
              {category.name}
              {active && <X aria-hidden="true" />}
            </Chip>
          );
        })}
      </div>

      <MenuItemFiltersSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        filters={filters}
        categories={categories}
        onApply={onChange}
      />
    </section>
  );
}
