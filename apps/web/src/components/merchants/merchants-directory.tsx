'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef } from 'react';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import {
  hasActiveFilters,
  parseMerchantFilters,
  serializeMerchantFilters,
  type MerchantFilters,
} from '@/lib/merchants/filters';
import { useMerchantsList } from '@/lib/merchants/use-merchants-list';
import { routes } from '@/lib/routes';

import { MerchantCard } from './merchant-card';
import { MerchantFiltersBar } from './merchant-filters-bar';
import { MerchantListSkeleton } from './merchant-list-skeleton';

export function MerchantsDirectory() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filters = useMemo(() => parseMerchantFilters(searchParams), [searchParams]);
  const anyActive = hasActiveFilters(filters);

  const query = useMerchantsList(filters);
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = query;

  const handleFiltersChange = useCallback(
    (next: MerchantFilters) => {
      const serialized = serializeMerchantFilters(next).toString();
      const target = serialized ? `${routes.home}?${serialized}` : routes.home;
      router.push(target, { scroll: false });
    },
    [router],
  );

  // Carga la siguiente página al acercarse al final de la lista.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !hasNextPage || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !isFetchingNextPage) {
          void fetchNextPage();
        }
      },
      { rootMargin: '200px' },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const items = query.data?.pages.flatMap((page) => page.items) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <MerchantFiltersBar filters={filters} onChange={handleFiltersChange} />

      <FavoritesReadError />

      {query.isPending ? (
        <MerchantListSkeleton />
      ) : query.isError && items.length === 0 ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar los comercios</p>
          <p className="text-sm text-ink-muted">
            {query.error instanceof ApiError
              ? query.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button variant="secondary" onClick={() => void query.refetch()}>
            Reintentar
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <Card className="items-start gap-3">
          <p className="font-display text-lg font-bold">
            {anyActive
              ? 'No encontramos comercios con esos filtros'
              : 'Todavía no hay comercios publicados'}
          </p>
          <p className="text-sm text-ink-muted">
            {anyActive
              ? 'Probá sacando algún filtro para ver más opciones.'
              : 'Volvé más tarde para descubrir comercios de tu barrio.'}
          </p>
          {anyActive && (
            <Button variant="secondary" onClick={() => handleFiltersChange({})}>
              Limpiar filtros
            </Button>
          )}
        </Card>
      ) : (
        <section
          aria-label="Listado de comercios"
          aria-busy={query.isFetching && !query.isFetchingNextPage ? true : undefined}
          className="flex flex-col gap-6"
        >
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((merchant, index) => (
              <li key={merchant.id}>
                <MerchantCard
                  merchant={merchant}
                  priority={index < 2}
                  favoriteAction={<FavoriteButton merchant={merchant} />}
                />
              </li>
            ))}
          </ul>

          {query.isFetchNextPageError && (
            <Card role="alert" className="items-start gap-2">
              <p className="text-sm text-ink-muted">
                {query.error instanceof ApiError
                  ? query.error.message
                  : errorMessage('internal_error', 500)}
              </p>
              <Button variant="secondary" onClick={() => void fetchNextPage()}>
                Reintentar
              </Button>
            </Card>
          )}

          {hasNextPage && !query.isFetchNextPageError && (
            <div ref={sentinelRef} className="flex justify-center pt-2">
              <Button
                variant="secondary"
                loading={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
              >
                {isFetchingNextPage ? 'Cargando más…' : 'Cargar más'}
              </Button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
