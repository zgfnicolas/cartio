'use client';

import { Star } from 'lucide-react';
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
  MERCHANT_PRICE_RANGES,
  MERCHANT_TYPE_ICONS,
  formatPriceRangeShort,
  type MenuItemTag,
  type MerchantTypeOption,
  type MerchantPriceRange,
  type MerchantType,
} from '@/lib/merchant-labels';
import type { MerchantFilters } from '@/lib/merchants/filters';

// RN-14: Puntuación mínima en pasos de media estrella; deja afuera a los "Nuevo".
export const MIN_SCORE_OPTIONS = [
  { value: 3, label: '3 o más' },
  { value: 4, label: '4 o más' },
  { value: 4.5, label: '4,5 o más' },
] as const;

export type MerchantSort = 'score' | 'nearby';

export type MerchantFiltersSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  filters: MerchantFilters;
  sort: MerchantSort;
  /** Si el navegador no da la ubicación o el usuario la negó, "Cerca tuyo" no se ofrece. */
  nearbyAvailable: boolean;
  /** Categorías de comercios traídas de la BD (con fallback estático). */
  categories?: readonly MerchantTypeOption[] | undefined;
  /** Se llama solo al tocar "Ver comercios": hasta entonces los cambios son un borrador. */
  onApply: (next: MerchantFilters, sort: MerchantSort) => void;
};

type Draft = {
  sort: MerchantSort;
  type: MerchantType | undefined;
  openNow: boolean;
  minScore: number | undefined;
  priceRange: MerchantPriceRange[];
  tags: MenuItemTag[];
};

function draftFrom(filters: MerchantFilters, sort: MerchantSort): Draft {
  return {
    sort,
    type: filters.type,
    openNow: filters.openNow === true,
    minScore: filters.minScore,
    priceRange: filters.priceRange ? [...filters.priceRange] : [],
    tags: filters.tags ? [...filters.tags] : [],
  };
}

function filtersFrom(draft: Draft): MerchantFilters {
  return {
    ...(draft.type ? { type: draft.type } : {}),
    ...(draft.openNow ? { openNow: true } : {}),
    ...(draft.minScore !== undefined ? { minScore: draft.minScore } : {}),
    ...(draft.priceRange.length > 0
      ? { priceRange: [...draft.priceRange].sort((a, b) => a - b) }
      : {}),
    ...(draft.tags.length > 0 ? { tags: [...draft.tags].sort() } : {}),
  };
}

function toggleInList<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function Section({
  legend,
  hint,
  children,
}: {
  legend: string;
  hint?: string | undefined;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-sans text-sm font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
      {hint && <p className="text-xs text-ink-muted">{hint}</p>}
    </fieldset>
  );
}

type FiltersFormProps = Omit<MerchantFiltersSheetProps, 'open' | 'onOpenChange'> & {
  onClose: () => void;
};

function FiltersForm({
  filters,
  sort,
  nearbyAvailable,
  categories = DEFAULT_MERCHANT_CATEGORIES,
  onApply,
  onClose,
}: FiltersFormProps) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(filters, sort));
  const update = (change: Partial<Draft>) => setDraft((current) => ({ ...current, ...change }));

  return (
    <>
      <BottomSheetHeader>
        <BottomSheetTitle>Filtros</BottomSheetTitle>
        <button
          type="button"
          onClick={() => setDraft(draftFrom({}, 'score'))}
          className="min-h-11 px-1 font-sans text-sm font-semibold text-blue underline underline-offset-4"
        >
          Limpiar
        </button>
      </BottomSheetHeader>

      <BottomSheetBody>
        <Section
          legend="Ordenar"
          hint={nearbyAvailable ? '"Cerca tuyo" pide tu ubicación. No la guardamos.' : undefined}
        >
          <Chip selected={draft.sort === 'score'} onClick={() => update({ sort: 'score' })}>
            Mejor puntuados
          </Chip>
          {nearbyAvailable && (
            <Chip selected={draft.sort === 'nearby'} onClick={() => update({ sort: 'nearby' })}>
              Cerca tuyo
            </Chip>
          )}
        </Section>

        <Section legend="Tipo">
          {categories.map((category) => {
            const TypeIcon = MERCHANT_TYPE_ICONS[category.slug];
            return (
              <Chip
                key={category.slug}
                selected={draft.type === category.slug}
                onClick={() =>
                  update({ type: draft.type === category.slug ? undefined : category.slug })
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

        <Section
          legend="Puntuación mínima"
          hint='Deja afuera a los comercios "Nuevo" (menos de 3 reseñas).'
        >
          {MIN_SCORE_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              selected={draft.minScore === option.value}
              onClick={() =>
                update({ minScore: draft.minScore === option.value ? undefined : option.value })
              }
            >
              <Star aria-hidden="true" className="fill-mustard" />
              {option.label}
            </Chip>
          ))}
        </Section>

        <Section legend="Rango de precio" hint="Gasto por persona.">
          {MERCHANT_PRICE_RANGES.map((price) => (
            <Chip
              key={price}
              selected={draft.priceRange.includes(price)}
              onClick={() => update({ priceRange: toggleInList(draft.priceRange, price) })}
            >
              {formatPriceRangeShort(price)}
            </Chip>
          ))}
        </Section>

        <Section legend="Etiquetas de producto">
          {MENU_ITEM_TAGS.map((tag) => (
            <Chip
              key={tag}
              selected={draft.tags.includes(tag)}
              onClick={() => update({ tags: toggleInList(draft.tags, tag) })}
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
            onApply(filtersFrom(draft), draft.sort);
            onClose();
          }}
        >
          Ver comercios
        </Button>
      </BottomSheetFooter>
    </>
  );
}

// Hoja "Filtros" de `09b-filtros-mobile`. Los cambios quedan en borrador hasta "Ver comercios";
// "Cancelar", Escape o tocar el fondo los descartan. "Ver N comercios" con la cantidad queda para
// cuando la API dé el total sin pedir la lista (#198, F5).
export function MerchantFiltersSheet({ open, onOpenChange, ...props }: MerchantFiltersSheetProps) {
  return (
    <BottomSheet open={open} onOpenChange={onOpenChange}>
      <BottomSheetContent aria-describedby={undefined}>
        {/* Se monta al abrir: así el borrador siempre arranca de los filtros reales. */}
        {open && <FiltersForm {...props} onClose={() => onOpenChange(false)} />}
      </BottomSheetContent>
    </BottomSheet>
  );
}
