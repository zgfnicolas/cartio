import type { MenuResponse } from '@cartio/shared';
import { BadgePlus, Sparkles, Star, UtensilsCrossed } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { chipVariants } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { MENU_ITEM_TAG_LABELS, formatPriceArs, formatScore } from '@/lib/merchant-profile/format';
import { cn } from '@/lib/utils';

export type MerchantMenuSectionProps = {
  menu: MenuResponse;
};

type MenuItem = MenuResponse['categories'][number]['items'][number];

function categoryAnchor(id: string): string {
  return `categoria-${id}`;
}

// Tarjeta de producto de docs/screens.md › Tarjeta de producto: foto de 80 px a la izquierda (o el
// cuadrado "Sin foto"), nombre, descripción, etiquetas y precio. Agotado: fondo `sunken`, sin
// sombra, nombre y precio tachados y "Agotado hoy".
function MenuItemCard({ item }: { item: MenuItem }) {
  // RN-14: la Puntuación del producto es visible desde 3 reseñas; antes "Nuevo".
  const hasScore = !item.isNew && item.averageScore !== null;
  const isTopRated = hasScore && item.averageScore !== null && item.averageScore >= 4.5;
  const soldOut = !item.available;

  return (
    <Card
      id={`plato-${item.id}`}
      className={cn(
        'h-full scroll-mt-32 flex-row items-start gap-3 transition-[transform,box-shadow] duration-120 target:border-blue target:ring-2 target:ring-blue',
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
          <span className="text-[0.6875rem] font-semibold">Sin foto</span>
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
          {isTopRated && !soldOut && (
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

// Menú de `03-menu-mobile`: chips de categorías que llevan a cada sección (fijos arriba al
// desplazarse, `03b`), un `h2` por categoría y el pie de los precios.
export function MerchantMenuSection({ menu }: MerchantMenuSectionProps) {
  const categories = menu.categories
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .filter((category) => category.items.length > 0);

  if (categories.length === 0) {
    return <EmptyState icon={<UtensilsCrossed />} title="Este comercio todavía no cargó su menú" />;
  }

  return (
    <div className="flex flex-col gap-6">
      <nav
        aria-label="Categorías del menú"
        className="sticky top-14 z-10 -mx-4 border-b border-line-muted bg-cream/95 px-4 py-2 backdrop-blur-xs md:top-18 lg:mx-0 lg:px-0"
      >
        <ul className="flex snap-x scroll-px-4 gap-2 overflow-x-auto py-1">
          {categories.map((category) => (
            <li key={category.id} className="snap-start">
              <a href={`#${categoryAnchor(category.id)}`} className={chipVariants()}>
                {category.name}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {categories.map((category) => {
        const items = category.items.toSorted((a, b) => a.sortOrder - b.sortOrder);
        return (
          <section
            key={category.id}
            id={categoryAnchor(category.id)}
            aria-labelledby={`${categoryAnchor(category.id)}-heading`}
            // Deja lugar a los chips fijos al saltar a la sección.
            className="flex scroll-mt-20 flex-col gap-3"
          >
            <h2
              id={`${categoryAnchor(category.id)}-heading`}
              className="font-display text-xl font-bold"
            >
              {category.name}
            </h2>
            {/* En pantallas anchas, de a dos: la columna del menú tiene lugar. */}
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {items.map((item) => (
                <li key={item.id}>
                  <MenuItemCard item={item} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <p className="text-xs text-ink-muted">
        Precios en pesos. El menú es para consultar: los pedidos se hacen en el mostrador.
      </p>
    </div>
  );
}
