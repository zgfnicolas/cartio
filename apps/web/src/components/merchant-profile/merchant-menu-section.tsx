'use client';

import type { MenuResponse } from '@cartio/shared';
import { BadgePlus, Search, Sparkles, Star, UtensilsCrossed, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip, chipVariants } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { MENU_ITEM_TAG_LABELS, formatPriceArs, formatScore } from '@/lib/merchant-profile/format';
import { cn } from '@/lib/utils';

export type MenuCategory = MenuResponse['categories'][number];
export type MenuItem = MenuCategory['items'][number];
export type MenuTag = MenuItem['tags'][number];

export type MenuFilterState = {
  search: string;
  onlyTopRated: boolean;
  selectedTags: MenuTag[];
};

export type ControlledMenuFilters = MenuFilterState & {
  onSearchChange: (value: string) => void;
  onToggleTopRated: () => void;
  onToggleTag: (tag: MenuTag) => void;
  onClear: () => void;
};

export type MerchantMenuSectionProps = {
  menu: MenuResponse;
  /** En pantallas chicas las categorías viven inline; en `lg+` se muestran en `WorkspaceSidebar`. */
  showCategoriesNav?: boolean;
  /** Filtros controlados por el contenedor (para sincronizar categorías en `WorkspaceSidebar`). */
  filters?: ControlledMenuFilters;
};

function categoryAnchor(id: string): string {
  return `categoria-${id}`;
}

// RN-14: destacados exige disponible, al menos 3 reseñas (!isNew) y puntaje >= 4,5.
export function isItemTopRated(item: MenuItem): boolean {
  return item.available && !item.isNew && item.averageScore !== null && item.averageScore >= 4.5;
}

export function getVisibleMenuCategories(menu: MenuResponse): MenuCategory[] {
  return menu.categories
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .filter((category) => category.items.length > 0);
}

export function filterMenuCategories(
  categories: MenuCategory[],
  filters: MenuFilterState,
): MenuCategory[] {
  const normalizedSearch = filters.search.trim().toLocaleLowerCase('es-AR');
  return categories
    .map((category) => ({
      ...category,
      items: category.items
        .toSorted((a, b) => a.sortOrder - b.sortOrder)
        .filter((item) => {
          if (filters.onlyTopRated && !isItemTopRated(item)) return false;
          if (
            filters.selectedTags.length > 0 &&
            !filters.selectedTags.every((tag) => item.tags.includes(tag))
          ) {
            return false;
          }
          if (!normalizedSearch) return true;
          const haystack = `${item.name} ${item.description ?? ''}`.toLocaleLowerCase('es-AR');
          return haystack.includes(normalizedSearch);
        }),
    }))
    .filter((category) => category.items.length > 0);
}

// Tarjeta de producto de docs/screens.md › Tarjeta de producto: foto de 80 px a la izquierda (o el
// cuadrado "Sin foto"), nombre, descripción, etiquetas y precio. Agotado: fondo `sunken`, sin
// sombra, nombre y precio tachados y "Agotado hoy".
function MenuItemCard({ item }: { item: MenuItem }) {
  // RN-14: la Puntuación del producto es visible desde 3 reseñas; antes "Nuevo".
  const hasScore = !item.isNew && item.averageScore !== null;
  const isTopRated = isItemTopRated(item);
  const soldOut = !item.available;

  return (
    <Card
      id={`plato-${item.id}`}
      className={cn(
        'h-full scroll-mt-24 flex-row items-start gap-3 transition-[transform,box-shadow] duration-120 target:border-blue target:ring-2 target:ring-blue',
        soldOut ? 'bg-sunken shadow-none' : 'hover:-translate-y-0.5 hover:shadow-lg',
      )}
    >
      {item.photoUrl ? (
        <img
          src={item.photoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          className="size-20 shrink-0 rounded-sm border-2 border-ink bg-sunken object-cover lg:size-24"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex size-20 shrink-0 flex-col items-center justify-center gap-1 rounded-sm border-2 border-dashed border-ink-muted bg-sunken text-ink-muted lg:size-24"
        >
          <UtensilsCrossed className="size-5" />
          <span className="text-xs font-semibold">Sin foto</span>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h3
          className={cn(
            'font-sans text-base font-semibold',
            soldOut ? 'text-ink-muted line-through' : 'text-ink',
          )}
        >
          {item.name}
        </h3>
        {item.description && <p className="text-sm text-ink-muted">{item.description}</p>}

        <div className="flex flex-wrap items-center gap-1.5">
          {soldOut && <Badge variant="closed">Agotado hoy</Badge>}
          {isTopRated && (
            <Badge variant="default" className="bg-orange-soft text-ink">
              <Sparkles aria-hidden="true" />
              Destacado
            </Badge>
          )}
          {hasScore && item.averageScore !== null ? (
            <span className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-ink">
              <Star aria-hidden="true" className="size-3.5 fill-mustard text-ink" />
              <span>
                <span className="sr-only">Puntuación </span>
                {formatScore(item.averageScore)}
              </span>
              <span className="font-normal text-ink-muted">
                ({item.reviewCount}
                <span className="sr-only"> reseñas</span>)
              </span>
            </span>
          ) : (
            <Badge variant="tag">
              <BadgePlus aria-hidden="true" />
              Nuevo
            </Badge>
          )}
          {item.tags.map((tag) => (
            <Badge key={tag} variant="tag">
              {MENU_ITEM_TAG_LABELS[tag]}
            </Badge>
          ))}
        </div>

        <p
          className={cn(
            'mt-auto font-mono text-base font-bold',
            soldOut ? 'text-ink-muted line-through' : 'text-ink',
          )}
        >
          {formatPriceArs(item.priceCents)}
        </p>
      </div>
    </Card>
  );
}

/**
 * Menú público del comercio (#419): elimina la barra sticky traslúcida que tapaba platos, suma
 * buscador y filtros rápidos por etiqueta (100 % en el cliente) y deja el salto de categorías en
 * `< lg` (en `lg+` viven en `WorkspaceSidebar`).
 */
export function MerchantMenuSection({
  menu,
  showCategoriesNav = true,
  filters,
}: MerchantMenuSectionProps) {
  const [internalSearch, setInternalSearch] = useState('');
  const [internalOnlyTopRated, setInternalOnlyTopRated] = useState(false);
  const [internalSelectedTags, setInternalSelectedTags] = useState<MenuTag[]>([]);

  const search = filters ? filters.search : internalSearch;
  const onlyTopRated = filters ? filters.onlyTopRated : internalOnlyTopRated;
  const selectedTags = filters ? filters.selectedTags : internalSelectedTags;

  const setSearch = filters ? filters.onSearchChange : setInternalSearch;
  const toggleTopRated = filters
    ? filters.onToggleTopRated
    : () => setInternalOnlyTopRated((prev) => !prev);
  const toggleTag = filters
    ? filters.onToggleTag
    : (tag: MenuTag) => {
        setInternalSelectedTags((current) =>
          current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag],
        );
      };
  const clearFilters = filters
    ? filters.onClear
    : () => {
        setInternalSearch('');
        setInternalOnlyTopRated(false);
        setInternalSelectedTags([]);
      };

  const categories = useMemo(() => getVisibleMenuCategories(menu), [menu]);

  const { availableTags, hasTopRated } = useMemo(() => {
    const tagSet = new Set<MenuTag>();
    let topRated = false;
    for (const category of categories) {
      for (const item of category.items) {
        if (isItemTopRated(item)) topRated = true;
        for (const tag of item.tags) tagSet.add(tag);
      }
    }
    return { availableTags: [...tagSet], hasTopRated: topRated };
  }, [categories]);

  const normalizedSearch = search.trim().toLocaleLowerCase('es-AR');
  const hasFilters = normalizedSearch.length > 0 || onlyTopRated || selectedTags.length > 0;

  const filteredCategories = useMemo(
    () => filterMenuCategories(categories, { search, onlyTopRated, selectedTags }),
    [categories, onlyTopRated, search, selectedTags],
  );

  if (categories.length === 0) {
    return <EmptyState icon={<UtensilsCrossed />} title="Este comercio todavía no cargó su menú" />;
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-lg border-2 border-ink bg-paper p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Buscar platos en el menú"
              placeholder="Buscar platos en el menú…"
              className="min-h-11 w-full rounded-sm border-2 border-ink bg-cream py-2 pr-12 pl-9 font-sans text-base text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-0 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-sm text-ink-muted hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            )}
          </div>
          {hasFilters && (
            <Button
              type="button"
              variant="secondary"
              onClick={clearFilters}
              className="self-start sm:self-auto"
            >
              Limpiar filtros
            </Button>
          )}
        </div>

        {(hasTopRated || availableTags.length > 0) && (
          <div role="group" aria-label="Filtrar platos" className="flex flex-wrap gap-2">
            {hasTopRated && (
              <Chip selected={onlyTopRated} onClick={toggleTopRated}>
                <Sparkles aria-hidden="true" className="size-4" />
                <span>Destacados</span>
              </Chip>
            )}
            {availableTags.map((tag) => (
              <Chip key={tag} selected={selectedTags.includes(tag)} onClick={() => toggleTag(tag)}>
                {MENU_ITEM_TAG_LABELS[tag]}
              </Chip>
            ))}
          </div>
        )}

        {/* En pantallas chicas las categorías se muestran acá; en lg+ viven en WorkspaceSidebar. */}
        {showCategoriesNav && filteredCategories.length > 0 && (
          <nav
            aria-label="Ir a categoría del menú"
            className="border-t-2 border-line-muted pt-3 lg:hidden"
          >
            <ul className="flex flex-wrap gap-2">
              {filteredCategories.map((category) => (
                <li key={category.id}>
                  <a href={`#${categoryAnchor(category.id)}`} className={chipVariants()}>
                    {category.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>

      {filteredCategories.length === 0 ? (
        <EmptyState
          icon={<Search />}
          title="No encontramos platos con esos filtros"
          titleAs="h2"
          action={
            <Button type="button" variant="secondary" onClick={clearFilters}>
              Limpiar filtros
            </Button>
          }
        >
          Probá con otra palabra o quitá alguna etiqueta para ver todo el menú.
        </EmptyState>
      ) : (
        filteredCategories.map((category) => (
          <section
            key={category.id}
            id={categoryAnchor(category.id)}
            aria-labelledby={`${categoryAnchor(category.id)}-heading`}
            className="flex scroll-mt-24 flex-col gap-3"
          >
            <div className="flex items-baseline justify-between gap-2">
              <h2
                id={`${categoryAnchor(category.id)}-heading`}
                className="font-display text-xl font-bold"
              >
                {category.name}
              </h2>
              <span className="font-mono text-xs text-ink-muted">
                {category.items.length} {category.items.length === 1 ? 'plato' : 'platos'}
              </span>
            </div>
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {category.items.map((item) => (
                <li key={item.id}>
                  <MenuItemCard item={item} />
                </li>
              ))}
            </ul>
          </section>
        ))
      )}

      <p className="text-xs text-ink-muted">
        Precios en pesos. El menú es para consultar: los pedidos se hacen en el mostrador.
      </p>
    </div>
  );
}
