'use client';

import { LocateFixed, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';

import { MERCHANT_TYPES, MERCHANT_TYPE_LABELS, type MerchantType } from '@/lib/merchant-labels';
import {
  countAdvancedFilters,
  hasActiveFilters,
  type MerchantFilters,
} from '@/lib/merchants/filters';
import { cn } from '@/lib/utils';

import { MerchantFiltersDialog } from './merchant-filters-dialog';

export type NearbyControl =
  | { status: 'hidden' }
  | { status: 'idle'; onToggle: () => void }
  | { status: 'locating'; onCancel: () => void }
  | { status: 'active'; onToggle: () => void };

export type MerchantFiltersBarProps = {
  filters: MerchantFilters;
  onChange: (next: MerchantFilters) => void;
  nearby?: NearbyControl | undefined;
};

const quickChipClass = (active: boolean) =>
  cn(
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border-2 border-ink px-3 py-2 font-sans text-sm font-semibold whitespace-nowrap shadow-sm',
    'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
    'hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
    active ? 'bg-blue-soft text-ink' : 'bg-paper text-ink',
  );

export function MerchantFiltersBar({ filters, onChange, nearby }: MerchantFiltersBarProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const advancedCount = countAdvancedFilters(filters);
  const anyActive = hasActiveFilters(filters);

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

  return (
    <section aria-label="Filtros de comercios" className="flex flex-col gap-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {nearby && nearby.status !== 'hidden' && (
          <button
            type="button"
            aria-pressed={nearby.status === 'active'}
            aria-busy={nearby.status === 'locating' ? true : undefined}
            onClick={nearby.status === 'locating' ? nearby.onCancel : nearby.onToggle}
            className={quickChipClass(nearby.status === 'active')}
          >
            <LocateFixed aria-hidden="true" className="size-4 shrink-0" />
            <span>{nearby.status === 'locating' ? 'Ubicando…' : 'Cerca tuyo'}</span>
          </button>
        )}

        <button
          type="button"
          aria-pressed={filters.openNow === true}
          onClick={toggleOpenNow}
          className={quickChipClass(filters.openNow === true)}
        >
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />
          Abierto ahora
        </button>

        {MERCHANT_TYPES.map((type) => {
          const active = filters.type === type;
          return (
            <button
              key={type}
              type="button"
              aria-pressed={active}
              onClick={() => toggleType(type)}
              className={quickChipClass(active)}
            >
              {MERCHANT_TYPE_LABELS[type]}
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          className={quickChipClass(advancedCount > 0)}
        >
          <SlidersHorizontal aria-hidden="true" className="size-4" />
          <span>{advancedCount > 0 ? `Filtros (${advancedCount})` : 'Filtros'}</span>
        </button>

        {anyActive && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full border-2 border-ink bg-sunken px-3 py-2 font-sans text-sm font-semibold whitespace-nowrap text-ink"
          >
            <X aria-hidden="true" className="size-4" />
            Limpiar filtros
          </button>
        )}
      </div>

      <MerchantFiltersDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        filters={filters}
        onApply={onChange}
      />
    </section>
  );
}
