'use client';

import { LocateFixed, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';

import { Chip, chipVariants, RemovableChip } from '@/components/ui/chip';
import {
  DEFAULT_MERCHANT_CATEGORIES,
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_ICONS,
  formatPriceRangeLabel,
  formatPriceRangeShort,
  type MerchantTypeOption,
  type MerchantType,
} from '@/lib/merchant-labels';
import { countActiveFilters, type MerchantFilters } from '@/lib/merchants/filters';

import { MerchantFiltersSheet, type MerchantSort } from './merchant-filters-sheet';

export type NearbyControl =
  | { status: 'hidden' }
  | { status: 'idle'; onToggle: () => void }
  | { status: 'locating'; onCancel: () => void }
  | { status: 'active'; onToggle: () => void };

export type MerchantFiltersBarProps = {
  filters: MerchantFilters;
  onChange: (next: MerchantFilters) => void;
  nearby?: NearbyControl | undefined;
  categories?: readonly MerchantTypeOption[] | undefined;
};

function formatScore(value: number): string {
  return String(value).replace('.', ',');
}

/** Saca un valor de una lista de filtros; si queda vacía, saca la clave. */
function withoutValue<K extends 'priceRange' | 'tags'>(
  filters: MerchantFilters,
  key: K,
  value: NonNullable<MerchantFilters[K]>[number],
): MerchantFilters {
  const next: MerchantFilters = { ...filters };
  const rest = (filters[key] ?? []).filter((item) => item !== value);
  if (rest.length > 0) {
    next[key] = rest as MerchantFilters[K];
  } else {
    delete next[key];
  }
  return next;
}

// Fila de chips de `09a` y `09e`: primero "Filtros · N", que abre la hoja; después los filtros de
// la hoja que están activos, para quitarlos de un toque; y al final los chips rápidos ("Cerca
// tuyo", "Abierto ahora" y los tipos), con "✕" cuando están elegidos.
// La fila va de borde a borde en el celular (`-mx-4 px-4`), con `py-2` para no recortar la sombra
// ni el anillo de foco, `scroll-snap` y un fundido a la derecha que avisa que sigue.
export function MerchantFiltersBar({
  filters,
  onChange,
  nearby,
  categories = DEFAULT_MERCHANT_CATEGORIES,
}: MerchantFiltersBarProps) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const nearbyAvailable = nearby !== undefined && nearby.status !== 'hidden';
  const nearbySelected = nearby?.status === 'active' || nearby?.status === 'locating';
  const activeCount = countActiveFilters(filters) + (nearbySelected ? 1 : 0);
  // Los activos van primero, como en el tablero: así se ven sin desplazar la fila.
  const categoriesActiveFirst = [...categories].sort(
    (a, b) => Number(b.slug === filters.type) - Number(a.slug === filters.type),
  );

  const toggleOpenNow = () => {
    const next: MerchantFilters = { ...filters };
    if (next.openNow) {
      delete next.openNow;
    } else {
      next.openNow = true;
    }
    onChange(next);
  };

  const toggleType = (type: MerchantType) => {
    const next: MerchantFilters = { ...filters };
    if (next.type === type) {
      delete next.type;
    } else {
      next.type = type;
    }
    onChange(next);
  };

  const removeMinScore = () => {
    const next: MerchantFilters = { ...filters };
    delete next.minScore;
    onChange(next);
  };

  const applyFromSheet = (next: MerchantFilters, sort: MerchantSort) => {
    onChange(next);
    if (!nearby || nearby.status === 'hidden') return;
    const wantsNearby = sort === 'nearby';
    if (wantsNearby === nearbySelected) return;
    if (nearby.status === 'locating') nearby.onCancel();
    else nearby.onToggle();
  };

  return (
    <section aria-label="Filtros de comercios">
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

        {filters.minScore !== undefined && (
          <RemovableChip className="snap-start" onClick={removeMinScore}>
            <span aria-hidden="true">★ {formatScore(filters.minScore)}+</span>
            <span className="sr-only">Puntuación {formatScore(filters.minScore)} o más</span>
          </RemovableChip>
        )}
        {filters.priceRange?.map((price) => (
          <RemovableChip
            key={price}
            className="snap-start"
            onClick={() => onChange(withoutValue(filters, 'priceRange', price))}
          >
            <span aria-hidden="true">{formatPriceRangeShort(price)}</span>
            <span className="sr-only">{formatPriceRangeLabel(price)}</span>
          </RemovableChip>
        ))}
        {filters.tags?.map((tag) => (
          <RemovableChip
            key={tag}
            className="snap-start"
            onClick={() => onChange(withoutValue(filters, 'tags', tag))}
          >
            {MENU_ITEM_TAG_LABELS[tag]}
          </RemovableChip>
        ))}

        {nearby && nearby.status !== 'hidden' && (
          <Chip
            selected={nearbySelected}
            aria-busy={nearby.status === 'locating' ? true : undefined}
            onClick={nearby.status === 'locating' ? nearby.onCancel : nearby.onToggle}
            className="snap-start"
          >
            <LocateFixed aria-hidden="true" />
            <span>{nearby.status === 'locating' ? 'Ubicando…' : 'Cerca tuyo'}</span>
            {nearby.status === 'active' && <X aria-hidden="true" />}
          </Chip>
        )}

        <Chip selected={filters.openNow === true} onClick={toggleOpenNow} className="snap-start">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
          Abierto ahora
          {filters.openNow && <X aria-hidden="true" />}
        </Chip>

        {categoriesActiveFirst.map((category) => {
          const active = filters.type === category.slug;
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

      <MerchantFiltersSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        filters={filters}
        sort={nearbySelected ? 'nearby' : 'score'}
        nearbyAvailable={nearbyAvailable}
        categories={categories}
        onApply={applyFromSheet}
      />
    </section>
  );
}
