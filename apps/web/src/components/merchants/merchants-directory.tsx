'use client';

import type { MerchantCard as MerchantCardData, NearbyMerchantCard } from '@cartio/shared';
import { List, Map as MapIcon, Store } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FavoriteButton } from '@/components/favorites/favorite-button';
import { FavoritesReadError } from '@/components/favorites/favorites-read-error';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from '@/components/ui/segmented-control';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import type { MerchantTypeOption } from '@/lib/merchant-labels';
import {
  hasActiveFilters,
  parseMerchantFilters,
  serializeMerchantFilters,
  type MerchantFilters,
} from '@/lib/merchants/filters';
import { useMerchantsList } from '@/lib/merchants/use-merchants-list';
import { useNearbyMerchantsList } from '@/lib/merchants/use-nearby-merchants-list';
import { type LocationErrorReason } from '@/lib/merchants/use-user-location';
import {
  EnsureUserLocationProvider,
  useSharedUserLocation,
} from '@/lib/merchants/user-location-context';
import { routes } from '@/lib/routes';

import { LocationPermissionDialog } from './location-permission-dialog';
import { MerchantCard } from './merchant-card';
import { MerchantFiltersBar, type NearbyControl } from './merchant-filters-bar';
import { MerchantListSkeleton } from './merchant-list-skeleton';
import { MerchantMap } from './merchant-map';

type DirectoryView = 'list' | 'map';

function assertNever(value: never): never {
  throw new Error(`Estado de ubicación inesperado: ${JSON.stringify(value)}`);
}

function locationErrorMessage(reason: LocationErrorReason): string {
  switch (reason) {
    case 'timeout':
      return 'Tardamos demasiado en obtener tu ubicación. El listado sigue ordenado por Puntaje ajustado.';
    case 'unavailable':
      return 'No pudimos obtener tu ubicación en este momento. El listado sigue ordenado por Puntaje ajustado.';
    case 'insecure':
      return 'Tu navegador solo permite usar la ubicación en conexiones seguras (HTTPS). Abrí Cartio con https para usar "Cerca tuyo".';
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
    description: 'Volvé más tarde para descubrir comercios de tu zona.',
  };
}

export type MerchantsDirectoryProps = {
  /** Nivel del título del directorio: `2` cuando vive debajo del Hero de visitantes. */
  headingLevel?: 1 | 2;
  /** Ancla para enlazar directo al catálogo desde el Hero. */
  id?: string;
  /** Cuando vive dentro de `DiscoveryHubSection`, omite el encabezado principal duplicado. */
  embedded?: boolean;
  /** Categorías de comercios desde la BD (con fallback estático). */
  categories?: readonly MerchantTypeOption[] | undefined;
};

export function MerchantsDirectory(props: MerchantsDirectoryProps = {}) {
  return (
    <EnsureUserLocationProvider>
      <MerchantsDirectoryContent {...props} />
    </EnsureUserLocationProvider>
  );
}

function MerchantsDirectoryContent({
  headingLevel = 1,
  id,
  embedded = false,
  categories,
}: MerchantsDirectoryProps) {
  const HeadingTag = headingLevel === 2 ? 'h2' : 'h1';
  const cardTitleAs = headingLevel === 2 ? 'h3' : 'h2';
  const searchParams = useSearchParams();
  const router = useRouter();
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const filters = useMemo(() => parseMerchantFilters(searchParams), [searchParams]);
  const anyActive = hasActiveFilters(filters);
  const view: DirectoryView = searchParams.get('view') === 'map' ? 'map' : 'list';

  const {
    gps: location,
    manualSelection,
    activeLocation,
    radiusMeters,
    areaSummary,
    requestGpsLocation,
    clearArea,
  } = useSharedUserLocation();
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);
  const [orderNotice, setOrderNotice] = useState('');
  const [selectedMerchantId, setSelectedMerchantId] = useState<string | null>(null);

  const isNearbyActive = activeLocation !== null;
  const listEnabled = view === 'list';

  const defaultQuery = useMerchantsList(filters, { enabled: listEnabled && !isNearbyActive });
  const nearbyQuery = useNearbyMerchantsList(filters, activeLocation, {
    enabled: listEnabled && isNearbyActive,
    radiusMeters,
  });
  const activeQuery = isNearbyActive ? nearbyQuery : defaultQuery;
  const { fetchNextPage, hasNextPage, isFetchingNextPage } = activeQuery;

  const pushDirectoryUrl = useCallback(
    (nextFilters: MerchantFilters, nextView: DirectoryView) => {
      const params = serializeMerchantFilters(nextFilters);
      if (nextView === 'map') params.set('view', 'map');
      const serialized = params.toString();
      const target = serialized ? `${routes.home}?${serialized}` : routes.home;
      router.push(target, { scroll: false });
    },
    [router],
  );

  const handleFiltersChange = useCallback(
    (next: MerchantFilters) => {
      pushDirectoryUrl(next, view);
    },
    [pushDirectoryUrl, view],
  );

  const handleViewChange = useCallback(
    (next: string) => {
      const nextView: DirectoryView = next === 'map' ? 'map' : 'list';
      if (nextView === view) return;
      pushDirectoryUrl(filters, nextView);
    },
    [filters, pushDirectoryUrl, view],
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
      requestGpsLocation();
      return;
    }
    setPermissionDialogOpen(true);
  };

  const handleExitNearby = () => {
    clearArea();
    setOrderNotice('Listado ordenado por Puntaje ajustado.');
  };

  const handleCancelLocating = () => {
    location.clearLocation();
    setOrderNotice('Búsqueda de ubicación cancelada. Listado ordenado por Puntaje ajustado.');
  };

  let nearbyControl: NearbyControl;
  if (manualSelection !== null) {
    nearbyControl = { status: 'active', onToggle: handleExitNearby };
  } else {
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
  }

  const deniedNotice =
    manualSelection === null && location.state.status === 'denied'
      ? 'Sin permiso de ubicación. El listado sigue ordenado por Puntaje ajustado; si querés usar "Cerca tuyo" más adelante, podés habilitarlo desde la configuración del navegador.'
      : null;
  const statusText =
    deniedNotice ??
    (manualSelection !== null
      ? `Listado ordenado por cercanía a ${areaSummary.fullLabel}.`
      : location.state.status === 'ready'
        ? 'Listado ordenado por cercanía.'
        : orderNotice);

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

  const canLocate = location.state.status !== 'denied' && location.state.status !== 'unsupported';

  const listSection = activeQuery.isPending ? (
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
            {anyActive && <Button onClick={() => handleFiltersChange({})}>Limpiar filtros</Button>}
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
              selected={merchant.id === selectedMerchantId}
              distanceMeters={'distanceMeters' in merchant ? merchant.distanceMeters : undefined}
              titleAs={cardTitleAs}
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
  );

  const mapElement = (className?: string) => (
    <MerchantMap
      filters={filters}
      hasActiveFilters={anyActive}
      onClearFilters={() => handleFiltersChange({})}
      userLocation={activeLocation}
      radiusMeters={radiusMeters}
      canLocate={canLocate}
      isLocating={location.state.status === 'locating'}
      onRequestCenterOnUser={handleNearbyRequest}
      selectedMerchantId={selectedMerchantId}
      onSelectMerchant={setSelectedMerchantId}
      className={className}
    />
  );

  const sharedHeaderAndNotices = (
    <>
      <MerchantFiltersBar
        filters={filters}
        onChange={handleFiltersChange}
        nearby={nearbyControl}
        categories={categories}
      />

      <p
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className={
          deniedNotice
            ? 'rounded-md border-2 border-ink bg-sunken p-3 font-sans text-sm text-ink'
            : 'sr-only'
        }
      >
        {statusText}
      </p>

      {manualSelection === null && location.state.status === 'error' && (
        <Card role="alert" className="items-start gap-2">
          <p className="font-display text-base font-bold">No pudimos ubicarte</p>
          <p className="text-sm text-ink-muted">{locationErrorMessage(location.state.reason)}</p>
          <Button variant="secondary" onClick={() => requestGpsLocation()}>
            Reintentar
          </Button>
        </Card>
      )}

      <FavoritesReadError />
    </>
  );

  return (
    <div id={id} className="flex scroll-mt-20 flex-col gap-6">
      {embedded ? (
        <div className="flex flex-col gap-5">
          {sharedHeaderAndNotices}
          {view === 'list'
            ? listSection
            : mapElement('h-[calc(100dvh-14rem)] min-h-104 lg:h-[calc(100dvh-13rem)]')}
        </div>
      ) : (
        <SegmentedTabs
          value={view}
          onValueChange={handleViewChange}
          className="flex flex-col gap-5"
        >
          <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-1">
              <HeadingTag className="font-display text-3xl font-extrabold tracking-tight text-balance">
                Comercios
              </HeadingTag>
              <p className="text-sm text-ink-muted">
                Menús, sellos y reseñas de los comercios de tu zona.
              </p>
            </div>
            <SegmentedTabsList
              aria-label="Vista de comercios"
              className="w-full sm:w-auto sm:min-w-52"
            >
              <SegmentedTabsTrigger value="list">
                <List aria-hidden="true" className="size-4" />
                Lista
              </SegmentedTabsTrigger>
              <SegmentedTabsTrigger value="map">
                <MapIcon aria-hidden="true" className="size-4" />
                Mapa
              </SegmentedTabsTrigger>
            </SegmentedTabsList>
          </header>

          {sharedHeaderAndNotices}

          <SegmentedTabsContent value="list">{listSection}</SegmentedTabsContent>
          <SegmentedTabsContent value="map">
            {mapElement('h-[calc(100dvh-14rem)] min-h-104 lg:h-[calc(100dvh-13rem)]')}
          </SegmentedTabsContent>
        </SegmentedTabs>
      )}

      <LocationPermissionDialog
        open={permissionDialogOpen}
        onOpenChange={setPermissionDialogOpen}
        onConfirm={() => {
          setOrderNotice('');
          requestGpsLocation();
        }}
      />
    </div>
  );
}
