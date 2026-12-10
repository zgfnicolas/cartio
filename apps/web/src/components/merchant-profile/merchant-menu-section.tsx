import type { MenuResponse } from '@cartio/shared';
import { Star, UtensilsCrossed } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { MENU_ITEM_TAG_LABELS, formatPriceArs, formatScore } from '@/lib/merchant-profile/format';

export type MerchantMenuSectionProps = {
  menu: MenuResponse;
};

export function MerchantMenuSection({ menu }: MerchantMenuSectionProps) {
  const categories = menu.categories
    .toSorted((a, b) => a.sortOrder - b.sortOrder)
    .filter((category) => category.items.length > 0);

  return (
    <section aria-labelledby="merchant-menu-heading" className="flex flex-col gap-5">
      <h2
        id="merchant-menu-heading"
        className="flex items-center gap-2 font-display text-2xl font-extrabold"
      >
        <UtensilsCrossed aria-hidden="true" className="size-6 shrink-0" />
        Menú
      </h2>

      {categories.length === 0 ? (
        <Card>
          <p className="text-sm text-ink-muted">Este comercio todavía no cargó su menú.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {categories.map((category) => {
            const items = category.items.toSorted((a, b) => a.sortOrder - b.sortOrder);
            return (
              <div key={category.id} className="flex flex-col gap-3">
                <h3 className="font-display text-xl font-bold">{category.name}</h3>
                <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {items.map((item) => {
                    // RN-14: la Puntuación del producto es visible desde 3 reseñas; antes "Nuevo".
                    const hasScore = !item.isNew && item.averageScore !== null;
                    return (
                      <li key={item.id}>
                        <Card className="h-full flex-row items-start justify-between gap-3">
                          <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <h4
                                className={
                                  item.available
                                    ? 'font-display text-base font-bold text-ink'
                                    : 'font-display text-base font-bold text-ink-muted line-through'
                                }
                              >
                                {item.name}
                              </h4>
                              <span className="shrink-0 font-mono text-sm font-bold text-ink">
                                {formatPriceArs(item.priceCents)}
                              </span>
                            </div>

                            {item.description && (
                              <p className="text-sm text-ink-muted">{item.description}</p>
                            )}

                            <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1">
                              {!item.available && <Badge variant="closed">Agotado</Badge>}
                              {hasScore && item.averageScore !== null ? (
                                <span
                                  aria-label={`Puntuación: ${formatScore(item.averageScore)} sobre 5, ${item.reviewCount} reseñas`}
                                  className="inline-flex items-center gap-1 font-sans text-xs font-semibold text-ink"
                                >
                                  <Star
                                    aria-hidden="true"
                                    className="size-3.5 fill-mustard text-ink"
                                  />
                                  <span>{formatScore(item.averageScore)}</span>
                                  <span className="font-normal text-ink-muted">
                                    ({item.reviewCount})
                                  </span>
                                </span>
                              ) : (
                                <Badge variant="tag">Nuevo</Badge>
                              )}
                              {item.tags.map((tag) => (
                                <Badge key={tag} variant="tag">
                                  {MENU_ITEM_TAG_LABELS[tag]}
                                </Badge>
                              ))}
                            </div>
                          </div>

                          {item.photoUrl && (
                            <img
                              src={item.photoUrl}
                              alt=""
                              loading="lazy"
                              decoding="async"
                              className="size-20 shrink-0 rounded-sm border-2 border-ink bg-sunken object-cover"
                            />
                          )}
                        </Card>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
