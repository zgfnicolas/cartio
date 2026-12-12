'use client';

import type { MerchantCard as MerchantCardData, NearbyMerchantCard } from '@cartio/shared';
import { Store } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import {
  hasActiveFilters,
  parseMerchantFilters,
  serializeMerchantFilters,
  type MerchantFilters,
} from '@/lib/merchants/filters';
import { useMerchantsList } from '@/lib/merchants/use-merchants-list';
import { useNearbyMerchantsList } from '@/lib/merchants/use-nearby-merchants-list';
import { useUserLocation, type LocationErrorReason } from '@/lib/merchants/use-user-location';
import { routes } from '@/lib/routes';

import { LocationPermissionDialog } from './location-permission-dialog';
import { MerchantCard } from './merchant-card';
import { MerchantFiltersBar, type NearbyControl } from './merchant-filters-bar';
import { MerchantListSkeleton } from './merchant-list-skeleton';

function assertNever(value: never): never {
  throw new Error(`Estado de ubicación inesperado: ${JSON.stringify(value)}`);
}

function locationErrorMessage(reason: LocationErrorReason): string {
  switch (reason) {
    case 'timeout':
      return 'Tardamos demasiado en obtener tu ubicación. El listado sigue ordenado por Puntaje ajustado.';
    case 'unavailable':
      return 'No pudimos obtener tu ubicación en este momento. El listado sigue ordenado por Puntaje ajustado.';
    default:
      return assertNever(reason);
  }
}

function getEmptyStateCopy(isNearbyActive: boolean, anyActive: boolean, hasMinScore: boolean) {
  if (isNearbyActive && anyActive) {
    return {
      title: 'No encontramos comercios cerca tuyo con esos filtros',
      description: 'Probá sacando algún filtro o mirá todos los comercios.',
    };
  }
  if (isNearbyActive) {
    return {
      title: 'No encontramos comercios cerca tuyo todavía',
      description: 'Podés ver todos los comercios ordenados por Puntaje ajustado.',
    };
  }
  if (anyActive) {
    return {
      title: 'No encontramos comercios con esos filtros',
      // RN-14: la Puntuación mínima deja afuera a los "Nuevo", que no tienen puntuación.
      description: hasMinScore
        ? 'Probá sacar algún filtro. La puntuación mínima deja afuera a los comercios "Nuevo", que todavía tienen menos de 3 reseñas.'
        : 'Probá sacar algún filtro para ver más opciones.',
    };
  }
  return {
    title: 'Todavía no hay comercios publicados',
    description: 'Volvé más tarde para descubrir comercios de tu barrio.',
  };
}

export function MerchantsDirectory() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filters = useMemo(() => parseMerchantFilters(searchParams), [searchParams]);
  const anyActive = hasActiveFilters(filters);

  const location = useUserLocation();
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);
  const [orderNotice, setOrderNotice] = useState('');

  const activeLocation = location.state.status === 'ready' ? location.state.location : null;
  const isNearbyActive = activeLocation !== null;

  const defaultQuery = useMerchantsList(filters, { enabled: !isNearbyActive });
  const nearbyQuery = useNearbyMerchantsList(filters, activeLocation, { enabled: isNearbyActive });
  const activeQuery = isNearbyActive ? nearbyQuery : defaultQuery;
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = activeQuery;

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

  const handleNearbyRequest = () => {
    if (location.hasGrantedPermission) {
      setOrderNotice('');
      location.requestLocation();
      return;
    }
    setPermissionDialogOpen(true);
  };

  const handleExitNearby = () => {
    location.clearLocation();
    setOrderNotice('Listado ordenado por Puntaje ajustado.');
  };

  const handleCancelLocating = () => {
    location.clearLocation();
    setOrderNotice('Búsqueda de ubicación cancelada. Listado ordenado por Puntaje ajustado.');
  };

  let nearbyControl: NearbyControl;
  switch (location.state.status) {
    case 'denied':
    case 'unsupported':
      nearbyControl = { status: 'hidden' };
      break;
    case 'locating':
      nearbyControl = { status: 'locating', onCancel: handleCancelLocating };
      break;
    case 'ready':
      nearbyControl = { status: 'active', onToggle: handleExitNearby };
      break;
    case 'idle':
    case 'error':
      nearbyControl = { status: 'idle', onToggle: handleNearbyRequest };
      break;
    default:
      nearbyControl = assertNever(location.state);
  }

  const deniedNotice =
    location.state.status === 'denied'
      ? 'Sin permiso de ubicación. El listado sigue ordenado por Puntaje ajustado; si querés usar "Cerca tuyo" más adelante, podés habilitarlo desde la configuración del navegador.'
      : null;
  const statusText =
    deniedNotice ??
    (location.state.status === 'ready' ? 'Listado ordenado por cercanía.' : orderNotice);

  const items: readonly (MerchantCardData | NearbyMerchantCard)[] = isNearbyActive
    ? (nearbyQuery.data?.pages.flatMap((page) => page.items) ?? [])
    : (defaultQuery.data?.pages.flatMap((page) => page.items) ?? []);

  const emptyCopy = getEmptyStateCopy(isNearbyActive, anyActive, filters.minScore !== undefined);
  // La lista viene paginada por cursor y la API no da el total: si hay más páginas, "Más de N".
  const countNoun = items.length === 1 ? 'comercio' : 'comercios';
  const countText = hasNextPage
    ? `Más de ${items.length} ${countNoun}`
    : `${items.length} ${countNoun}`;
  const summary = `${countText} · ordenados por ${isNearbyActive ? 'distancia' : 'puntuación'}`;

  return (
    <div className="flex flex-col gap-6">
      <MerchantFiltersBar filters={filters} onChange={handleFiltersChange} nearby={nearbyControl} />

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={deniedNotice ? 'text-xs text-ink-muted' : 'sr-only'}
      >
        {statusText}
      </p>

      {location.state.status === 'error' && (
        <Card role="alert" className="items-start gap-2">
          <p className="font-display text-base font-bold">No pudimos ubicarte</p>
          <p className="text-sm text-ink-muted">{locationErrorMessage(location.state.reason)}</p>
          <Button variant="secondary" onClick={location.requestLocation}>
            Reintentar
          </Button>
        </Card>
      )}

      <FavoritesReadError />

      {activeQuery.isPending ? (
        <MerchantListSkeleton />
      ) : activeQuery.isError && items.length === 0 ? (
        <Card role="alert" className="items-start gap-3">
          <p className="font-display text-lg font-bold">No pudimos cargar los comercios</p>
          <p className="text-sm text-ink-muted">
            {activeQuery.error instanceof ApiError
              ? activeQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void activeQuery.refetch()}>
              Reintentar
            </Button>
            {isNearbyActive && (
              <Button variant="secondary" onClick={handleExitNearby}>
                Ver todos los comercios
              </Button>
            )}
          </div>
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon={anyActive || isNearbyActive ? '0' : <Store />}
          title={emptyCopy.title}
          action={
            anyActive || isNearbyActive ? (
              <div className="flex flex-col items-center gap-3">
                {anyActive && (
                  <Button onClick={() => handleFiltersChange({})}>Limpiar filtros</Button>
                )}
                {isNearbyActive && (
                  <Button variant="secondary" onClick={handleExitNearby}>
                    Ver todos los comercios
                  </Button>
                )}
              </div>
            ) : undefined
          }
        >
          {emptyCopy.description}
        </EmptyState>
      ) : (
        <section
          aria-label="Listado de comercios"
          aria-busy={activeQuery.isFetching && !isFetchingNextPage ? true : undefined}
          className="flex flex-col gap-4"
        >
          <p className="text-xs text-ink-muted">{summary}</p>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((merchant, index) => (
              <li key={merchant.id}>
                <MerchantCard
                  merchant={merchant}
                  priority={index < 2}
                  distanceMeters={
                    'distanceMeters' in merchant ? merchant.distanceMeters : undefined
                  }
                  favoriteAction={<FavoriteButton merchant={merchant} />}
                />
              </li>
            ))}
          </ul>

          {activeQuery.isFetchNextPageError && (
            <Card role="alert" className="items-start gap-2">
              <p className="text-sm text-ink-muted">
                {activeQuery.error instanceof ApiError
                  ? activeQuery.error.message
                  : errorMessage('internal_error', 500)}
              </p>
              <Button variant="secondary" onClick={() => void fetchNextPage()}>
                Reintentar
              </Button>
            </Card>
          )}

          {hasNextPage && !activeQuery.isFetchNextPageError && (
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

      <LocationPermissionDialog
        open={permissionDialogOpen}
        onOpenChange={setPermissionDialogOpen}
        onConfirm={() => {
          setOrderNotice('');
          location.requestLocation();
        }}
      />
    </div>
  );
}
