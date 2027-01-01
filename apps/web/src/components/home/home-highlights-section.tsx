'use client';

import { CATALOG_SEARCH_MAX_LENGTH } from '@cartio/shared';
import { ArrowRight, Search, Store, UtensilsCrossed } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useId, type FormEvent, type ReactNode } from 'react';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { CompactMenuItemCard } from '@/components/menu-catalog/menu-item-cards';
import { MerchantCard } from '@/components/merchants/merchant-card';
import { MerchantListSkeleton } from '@/components/merchants/merchant-list-skeleton';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { SectionBand } from '@/components/ui/section-band';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useHomeHighlights } from '@/lib/home/use-home-highlights';
import { routes } from '@/lib/routes';

/** Buscar sigue a un paso: el formulario lleva al catálogo, también sin JavaScript. */
function HomeSearch() {
  const router = useRouter();
  const inputId = useId();

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = new FormData(event.currentTarget).get('q');
    const trimmed = typeof query === 'string' ? query.trim() : '';
    router.push(
      trimmed
        ? `${routes.merchants}?${new URLSearchParams({ q: trimmed }).toString()}`
        : routes.merchants,
    );
  };

  return (
    <form
      role="search"
      action={routes.merchants}
      onSubmit={handleSubmit}
      className="flex w-full flex-col gap-1.5 sm:max-w-md"
    >
      <label htmlFor={inputId} className="font-sans text-sm font-semibold text-ink">
        Buscar comercio o dirección
      </label>
      <div className="flex gap-2">
        <input
          id={inputId}
          name="q"
          type="search"
          maxLength={CATALOG_SEARCH_MAX_LENGTH}
          placeholder="Ej. parrilla, heladería, Junín"
          className="min-h-11 min-w-0 flex-1 rounded-md border-2 border-ink bg-paper px-3 text-base text-ink shadow-sm placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        />
        <Button type="submit" variant="secondary">
          <Search aria-hidden="true" />
          Buscar
        </Button>
      </div>
    </form>
  );
}

function HighlightBlock({
  title,
  linkHref,
  linkLabel,
  children,
}: {
  title: string;
  linkHref: string;
  linkLabel: string;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h3 id={headingId} className="font-display text-2xl font-extrabold text-ink">
        {title}
      </h3>
      {children}
      <Button asChild variant="secondary" className="self-start">
        <Link href={linkHref}>
          {linkLabel}
          <ArrowRight aria-hidden="true" />
        </Link>
      </Button>
    </section>
  );
}

function MenuItemListSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <span className="sr-only">Cargando platos…</span>
      {Array.from({ length: 10 }, (_, index) => (
        <Card key={index} className="flex-row items-start gap-3 p-3.5">
          <Skeleton className="size-20 shrink-0 rounded-sm sm:size-22" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-5 w-20" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/**
 * Los 10 comercios y los 10 platos destacados (RN-47), sin filtros ni paginación: todo lo demás
 * está en `/comercios` y `/platos`.
 */
export function HomeHighlightsSection() {
  const query = useHomeHighlights();
  const merchants = query.data?.merchants ?? [];
  const menuItems = query.data?.menuItems ?? [];

  let lists: ReactNode;
  if (query.isPending) {
    // Mismos títulos, botones y cantidad que los destacados: al llegar nada se corre (#448).
    lists = (
      <>
        <HighlightBlock
          title="Comercios mejor puntuados"
          linkHref={routes.merchants}
          linkLabel="Ver todos los comercios"
        >
          <MerchantListSkeleton count={10} />
        </HighlightBlock>
        <HighlightBlock
          title="Platos mejor puntuados"
          linkHref={routes.menuItems}
          linkLabel="Ver todos los platos"
        >
          <MenuItemListSkeleton />
        </HighlightBlock>
      </>
    );
  } else if (query.isError && !query.data) {
    lists = (
      <Card role="alert" className="items-start gap-3">
        <p className="font-display text-lg font-bold">No pudimos cargar los destacados</p>
        <p className="text-sm text-ink-muted">
          {query.error instanceof ApiError
            ? query.error.message
            : errorMessage('internal_error', 500)}
        </p>
        <Button variant="secondary" onClick={() => void query.refetch()}>
          Reintentar
        </Button>
      </Card>
    );
  } else {
    lists = (
      <>
        <HighlightBlock
          title="Comercios mejor puntuados"
          linkHref={routes.merchants}
          linkLabel="Ver todos los comercios"
        >
          <FavoritesReadError />
          {merchants.length === 0 ? (
            <EmptyState icon={<Store />} title="Todavía no hay comercios publicados">
              Volvé más tarde para descubrir comercios de tu zona.
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {merchants.map((merchant, index) => (
                <li key={merchant.id}>
                  <MerchantCard
                    merchant={merchant}
                    priority={index < 2}
                    titleAs="h4"
                    favoriteAction={<FavoriteButton merchant={merchant} />}
                  />
                </li>
              ))}
            </ul>
          )}
        </HighlightBlock>

        <HighlightBlock
          title="Platos mejor puntuados"
          linkHref={routes.menuItems}
          linkLabel="Ver todos los platos"
        >
          {menuItems.length === 0 ? (
            <EmptyState icon={<UtensilsCrossed />} title="Todavía no hay platos publicados">
              Volvé más tarde para descubrir qué comer.
            </EmptyState>
          ) : (
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {menuItems.map((item) => (
                <li key={item.id}>
                  <CompactMenuItemCard item={item} titleAs="h4" />
                </li>
              ))}
            </ul>
          )}
        </HighlightBlock>
      </>
    );
  }

  return (
    <SectionBand tone="cream" className="border-b-2 border-ink">
      <div className="flex flex-col gap-8">
        <div
          id="explorar"
          tabIndex={-1}
          className="flex scroll-mt-20 flex-col gap-4 border-b-2 border-ink pb-5 sm:flex-row sm:items-end sm:justify-between"
        >
          <div className="flex flex-col gap-1">
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-balance text-ink sm:text-4xl">
              Explorá tu zona
            </h2>
            <p className="max-w-[56ch] text-sm text-ink-muted sm:text-base">
              Los comercios y los platos con mejores reseñas verificadas.
            </p>
          </div>
          <HomeSearch />
        </div>
        <div id="mejor-puntuados" tabIndex={-1} className="flex scroll-mt-20 flex-col gap-10">
          {lists}
        </div>
      </div>
    </SectionBand>
  );
}
