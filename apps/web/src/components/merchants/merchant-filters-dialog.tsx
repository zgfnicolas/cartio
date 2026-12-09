'use client';

import { useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  MENU_ITEM_TAGS,
  MENU_ITEM_TAG_LABELS,
  MERCHANT_PRICE_RANGES,
  formatPriceRange,
  formatPriceRangeLabel,
  type MenuItemTag,
  type MerchantPriceRange,
} from '@/lib/merchant-labels';
import type { MerchantFilters } from '@/lib/merchants/filters';
import { cn } from '@/lib/utils';

// RN-14: Puntuación mínima en pasos de media estrella; deja afuera a los "Nuevo".
const MIN_SCORE_OPTIONS = [
  { value: 3.5, label: '3,5+' },
  { value: 4, label: '4+' },
  { value: 4.5, label: '4,5+' },
] as const;

export type MerchantFiltersDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: MerchantFilters;
  onApply: (next: MerchantFilters) => void;
};

type DraftState = {
  minScore: number | undefined;
  priceRange: MerchantPriceRange[];
  tags: MenuItemTag[];
};

function draftFromFilters(filters: MerchantFilters): DraftState {
  return {
    minScore: filters.minScore,
    priceRange: filters.priceRange ? [...filters.priceRange] : [],
    tags: filters.tags ? [...filters.tags] : [],
  };
}

function toggleInList<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

const chipClass = (active: boolean) =>
  cn(
    'inline-flex min-h-11 items-center justify-center rounded-full border-2 border-ink px-3 py-2 font-sans text-sm font-semibold shadow-sm',
    'motion-safe:transition-[transform,box-shadow] motion-safe:duration-120',
    'hover:-translate-y-0.5 motion-reduce:hover:translate-y-0',
    active ? 'bg-blue-soft text-ink' : 'bg-paper text-ink',
  );

type FiltersFormProps = {
  filters: MerchantFilters;
  onApply: (next: MerchantFilters) => void;
  onClose: () => void;
};

function FiltersForm({ filters, onApply, onClose }: FiltersFormProps) {
  const [draft, setDraft] = useState<DraftState>(() => draftFromFilters(filters));

  const handleApply = () => {
    const next: MerchantFilters = {
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.openNow ? { openNow: true } : {}),
      ...(draft.minScore !== undefined ? { minScore: draft.minScore } : {}),
      ...(draft.priceRange.length > 0 ? { priceRange: draft.priceRange } : {}),
      ...(draft.tags.length > 0 ? { tags: draft.tags } : {}),
    };
    onApply(next);
    onClose();
  };

  const handleReset = () => {
    setDraft({ minScore: undefined, priceRange: [], tags: [] });
  };

  return (
    <>
      <div className="flex flex-col gap-5">
        <fieldset className="flex flex-col gap-2">
          <legend className="font-display text-sm font-bold">Rango de precio</legend>
          <div className="flex flex-wrap gap-2">
            {MERCHANT_PRICE_RANGES.map((price) => {
              const active = draft.priceRange.includes(price);
              return (
                <button
                  key={price}
                  type="button"
                  aria-pressed={active}
                  aria-label={formatPriceRangeLabel(price)}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      priceRange: toggleInList(current.priceRange, price),
                    }))
                  }
                  className={cn(chipClass(active), 'min-w-12 font-mono')}
                >
                  {formatPriceRange(price)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="font-display text-sm font-bold">Puntuación mínima</legend>
          <div className="flex flex-wrap gap-2">
            {MIN_SCORE_OPTIONS.map((option) => {
              const active = draft.minScore === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      minScore: current.minScore === option.value ? undefined : option.value,
                    }))
                  }
                  className={chipClass(active)}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="font-display text-sm font-bold">Etiquetas del menú</legend>
          <div className="flex flex-wrap gap-2">
            {MENU_ITEM_TAGS.map((tag) => {
              const active = draft.tags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  aria-pressed={active}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      tags: toggleInList(current.tags, tag),
                    }))
                  }
                  className={chipClass(active)}
                >
                  {MENU_ITEM_TAG_LABELS[tag]}
                </button>
              );
            })}
          </div>
        </fieldset>
      </div>

      <DialogFooter>
        <Button variant="secondary" onClick={handleReset}>
          Limpiar
        </Button>
        <Button variant="default" onClick={handleApply}>
          Aplicar
        </Button>
      </DialogFooter>
    </>
  );
}

export function MerchantFiltersDialog({
  open,
  onOpenChange,
  filters,
  onApply,
}: MerchantFiltersDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Más filtros</DialogTitle>
          <DialogDescription>
            Combiná rango de precio, puntuación mínima y etiquetas del menú.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <FiltersForm filters={filters} onApply={onApply} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}
