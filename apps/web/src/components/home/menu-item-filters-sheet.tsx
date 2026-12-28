'use client';

import type { MenuItemCatalogSort } from '@cartio/shared';
import { useState, type ReactNode } from 'react';

import {
  BottomSheet,
  BottomSheetBody,
  BottomSheetClose,
  BottomSheetContent,
  BottomSheetFooter,
  BottomSheetHeader,
  BottomSheetTitle,
} from '@/components/ui/bottom-sheet';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import {
  DEFAULT_MERCHANT_CATEGORIES,
  MENU_ITEM_TAGS,
  MENU_ITEM_TAG_LABELS,
  MERCHANT_TYPE_ICONS,
  type MenuItemTag,
  type MerchantTypeOption,
  type MerchantType,
} from '@/lib/merchant-labels';
import type { MenuItemCatalogFilters } from '@/lib/menu/use-menu-items-catalog';

export const MENU_ITEM_SORT_OPTIONS: readonly { value: MenuItemCatalogSort; label: string }[] = [
  { value: 'score', label: 'Mejor puntuados' },
  { value: 'price_asc', label: 'Menor precio' },
  { value: 'price_desc', label: 'Mayor precio' },
];

export const MENU_ITEM_MAX_PRICE_OPTIONS: readonly { cents: number; label: string }[] = [
  { cents: 500_000, label: 'Hasta $5.000' },
  { cents: 1_000_000, label: 'Hasta $10.000' },
  { cents: 2_000_000, label: 'Hasta $20.000' },
  { cents: 3_000_000, label: 'Hasta $30.000' },
];

export function formatMenuItemMaxPrice(cents: number): string {
  const matched = MENU_ITEM_MAX_PRICE_OPTIONS.find((option) => option.cents === cents);
  if (matched) return matched.label;
  return `Hasta $ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(cents / 100)}`;
}

export type MenuItemFiltersSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: MenuItemCatalogFilters;
  categories?: readonly MerchantTypeOption[] | undefined;
  onApply: (next: MenuItemCatalogFilters) => void;
};

type Draft = {
  sort: MenuItemCatalogSort;
  merchantType: MerchantType | undefined;
  openNow: boolean;
  maxPriceCents: number | undefined;
  tag: MenuItemTag | undefined;
};

function draftFrom(filters: MenuItemCatalogFilters): Draft {
  return {
    sort: filters.sort ?? 'score',
    merchantType: filters.merchantType,
    openNow: filters.openNow === true,
    maxPriceCents: filters.maxPriceCents,
    tag: filters.tag,
  };
}

function Section({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-sans text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function MenuItemFiltersForm({
  filters,
  categories = DEFAULT_MERCHANT_CATEGORIES,
  onApply,
  onClose,
}: Omit<MenuItemFiltersSheetProps, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(filters));
  const update = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));

  return (
    <>
      <BottomSheetHeader>
        <BottomSheetTitle>Filtros de platos</BottomSheetTitle>
        <button
          type="button"
          onClick={() => setDraft(draftFrom({ sort: 'score' }))}
          className="min-h-11 px-1 font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Limpiar
        </button>
      </BottomSheetHeader>

      <BottomSheetBody>
        <Section legend="Ordenar">
          {MENU_ITEM_SORT_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              selected={draft.sort === option.value}
              onClick={() => update({ sort: option.value })}
            >
              {option.label}
            </Chip>
          ))}
        </Section>

        <Section legend="Tipo de comercio">
          {categories.map((category) => {
            const TypeIcon = MERCHANT_TYPE_ICONS[category.slug];
            return (
              <Chip
                key={category.slug}
                selected={draft.merchantType === category.slug}
                onClick={() =>
                  update({
                    merchantType: draft.merchantType === category.slug ? undefined : category.slug,
                  })
                }
              >
                <TypeIcon aria-hidden="true" />
                {category.name}
              </Chip>
            );
          })}
        </Section>

        <Section legend="Cuándo">
          <Chip selected={draft.openNow} onClick={() => update({ openNow: !draft.openNow })}>
            Abierto ahora
          </Chip>
        </Section>

        <Section legend="Precio máximo del plato">
          {MENU_ITEM_MAX_PRICE_OPTIONS.map((option) => (
            <Chip
              key={option.cents}
              selected={draft.maxPriceCents === option.cents}
              onClick={() =>
                update({
                  maxPriceCents: draft.maxPriceCents === option.cents ? undefined : option.cents,
                })
              }
            >
              {option.label}
            </Chip>
          ))}
        </Section>

        <Section legend="Etiqueta alimentaria">
          {MENU_ITEM_TAGS.map((tag) => (
            <Chip
              key={tag}
              selected={draft.tag === tag}
              onClick={() => update({ tag: draft.tag === tag ? undefined : tag })}
            >
              {MENU_ITEM_TAG_LABELS[tag]}
            </Chip>
          ))}
        </Section>
      </BottomSheetBody>

      <BottomSheetFooter>
        <BottomSheetClose asChild>
          <Button variant="secondary">Cancelar</Button>
        </BottomSheetClose>
        <Button
          onClick={() => {
            onApply({
              q: filters.q,
              sort: draft.sort,
              ...(draft.merchantType ? { merchantType: draft.merchantType } : {}),
              ...(draft.openNow ? { openNow: true } : {}),
              ...(draft.maxPriceCents !== undefined ? { maxPriceCents: draft.maxPriceCents } : {}),
              ...(draft.tag ? { tag: draft.tag } : {}),
            });
            onClose();
          }}
        >
          Ver platos
        </Button>
      </BottomSheetFooter>
    </>
  );
}

export function MenuItemFiltersSheet({
  open,
  onOpenChange,
  filters,
  categories,
  onApply,
}: MenuItemFiltersSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent aria-describedby={undefined}>
        {open && (
          <MenuItemFiltersForm
            filters={filters}
            categories={categories}
            onApply={onApply}
            onClose={() => onOpenChange(false)}
          />
        )}
      </BottomSheetContent>
    </BottomSheet>
  );
}
