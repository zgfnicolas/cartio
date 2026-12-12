'use client';

import { WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import {
  SegmentedTabs,
  SegmentedTabsContent,
  SegmentedTabsList,
  SegmentedTabsTrigger,
} from '@/components/ui/segmented-control';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { errorMessage } from '@/lib/api/error-messages';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { routes } from '@/lib/routes';
import { sortStampCards } from '@/lib/stamps/format-stamp-dates';
import { useStampCards } from '@/lib/stamps/use-stamp-cards';
import { useVisitHistory } from '@/lib/stamps/use-visit-history';

import { StampCard } from './stamp-card';
import { VisitHistoryList } from './visit-history-list';

type StampsTab = 'cards' | 'history';

function CardsSkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Cargando tus cartones…</span>
      <Skeleton className="h-56 w-full rounded-lg" />
      <Skeleton className="h-56 w-full rounded-lg" />
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-3">
      <span className="sr-only">Cargando tu historial de visitas…</span>
      <Skeleton className="h-16 w-full rounded-md" />
      <Skeleton className="h-16 w-full rounded-md" />
      <Skeleton className="h-16 w-full rounded-md" />
    </div>
  );
}

/** Pantalla privada "Mis sellos" del cliente: cartones por comercio e historial de visitas (HU-08). */
export function MyStampsScreen() {
  const userQuery = useCurrentUser();
  const [activeTab, setActiveTab] = useState<StampsTab>('cards');

  const profile = userQuery.data;
  // RN-27: solo clientes ven cartones e historial. RN-22: consulta de solo lectura permitida sin
  // verificar email (docs/roles.md); AppShell mantiene visible el aviso de verificación.
  const isCustomer = profile?.role === 'customer';

  const stampCards = useStampCards({ enabled: isCustomer });
  const visitHistory = useVisitHistory({ enabled: isCustomer && activeTab === 'history' });

  if (userQuery.isPending) {
    return (
      <section className="flex flex-col gap-6">
        <div role="status" aria-busy="true" className="flex flex-col gap-4">
          <span className="sr-only">Cargando…</span>
          <Skeleton className="h-9 w-40" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-56 w-full rounded-lg" />
        </div>
      </section>
    );
  }

  if (userQuery.isError || !profile) {
    return (
      <section className="flex flex-col gap-6">
        <h1 className="font-display text-h1 font-extrabold">Mis sellos</h1>
        <Card role="alert" className="items-start gap-3">
          <h2 className="font-display text-xl font-bold">No pudimos cargar tu perfil</h2>
          <p className="text-sm text-ink-muted">
            {userQuery.error instanceof ApiError
              ? userQuery.error.message
              : errorMessage('internal_error', 500)}
          </p>
          <Button
            variant="secondary"
            loading={userQuery.isFetching}
            onClick={() => void userQuery.refetch()}
          >
            Reintentar
          </Button>
        </Card>
      </section>
    );
  }

  // RN-27: un administrador no tiene cartones ni historial de cliente.
  if (profile.role !== 'customer') {
    return (
      <section className="flex flex-col gap-6">
        <h1 className="font-display text-h1 font-extrabold">Mis sellos</h1>
        <Card className="items-start gap-3">
          <p className="text-sm text-ink-muted">Esta pantalla es solo para clientes.</p>
          <Button asChild variant="secondary">
            <Link href={routes.home}>Volver al inicio</Link>
          </Button>
        </Card>
      </section>
    );
  }

  const sortedCards = stampCards.data ? sortStampCards(stampCards.data.items) : [];
  const visits = visitHistory.data?.pages.flatMap((page) => page.items) ?? [];
  const nextPageError =
    visitHistory.isFetchNextPageError && visitHistory.error
      ? visitHistory.error instanceof ApiError
        ? visitHistory.error.message
        : errorMessage('internal_error', 500)
      : null;

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h1 font-extrabold">Mis sellos</h1>
        <p className="text-sm text-ink-muted">
          Tus cartones por comercio y el historial de tus visitas.
        </p>
      </div>

      <SegmentedTabs
        value={activeTab}
        onValueChange={(value) => {
          if (value === 'cards' || value === 'history') setActiveTab(value);
        }}
        className="flex flex-col gap-6"
      >
        <SegmentedTabsList aria-label="Secciones de Mis sellos">
          <SegmentedTabsTrigger value="cards">
            {sortedCards.length > 0 ? `Cartones (${sortedCards.length})` : 'Cartones'}
          </SegmentedTabsTrigger>
          <SegmentedTabsTrigger value="history">Historial</SegmentedTabsTrigger>
        </SegmentedTabsList>

        <SegmentedTabsContent value="cards" className="gap-6">
          {stampCards.isPending ? (
            <CardsSkeleton />
          ) : stampCards.isError ? (
            <Card role="alert" className="items-start gap-3">
              <h2 className="font-display text-xl font-bold">No pudimos cargar tus cartones</h2>
              <p className="text-sm text-ink-muted">
                {stampCards.error instanceof ApiError
                  ? stampCards.error.message
                  : errorMessage('internal_error', 500)}
              </p>
              <Button
                variant="secondary"
                loading={stampCards.isFetching}
                onClick={() => void stampCards.refetch()}
              >
                Reintentar
              </Button>
            </Card>
          ) : sortedCards.length === 0 ? (
            <EmptyState
              icon={<WalletCards />}
              title="Tu primer sello te espera"
              action={
                <div className="flex flex-col items-center gap-2">
                  <Button asChild>
                    <Link href={routes.scan}>Escanear QR del comercio</Link>
                  </Button>
                  <Link
                    href={routes.myQr}
                    className="inline-flex min-h-11 items-center justify-center font-sans text-sm font-semibold text-blue underline underline-offset-4"
                  >
                    O mostrá tu QR en la caja
                  </Link>
                </div>
              }
            >
              Cuando pagues en un comercio de Cartio, pedile a la caja el QR y escanealo. Cada
              visita suma un sello.
            </EmptyState>
          ) : (
            <ul aria-label="Cartones por comercio" className="flex flex-col gap-6">
              {sortedCards.map((card) => (
                <li key={card.merchant.id}>
                  <StampCard card={card} />
                </li>
              ))}
            </ul>
          )}
        </SegmentedTabsContent>

        <SegmentedTabsContent value="history" className="gap-4">
          {visitHistory.isPending ? (
            <HistorySkeleton />
          ) : visitHistory.isError && visits.length === 0 ? (
            <Card role="alert" className="items-start gap-3">
              <h2 className="font-display text-xl font-bold">No pudimos cargar tu historial</h2>
              <p className="text-sm text-ink-muted">
                {visitHistory.error instanceof ApiError
                  ? visitHistory.error.message
                  : errorMessage('internal_error', 500)}
              </p>
              <Button
                variant="secondary"
                loading={visitHistory.isFetching}
                onClick={() => void visitHistory.refetch()}
              >
                Reintentar
              </Button>
            </Card>
          ) : (
            <VisitHistoryList
              items={visits}
              hasNextPage={Boolean(visitHistory.hasNextPage)}
              isFetchingNextPage={visitHistory.isFetchingNextPage}
              nextPageError={nextPageError}
              onLoadMore={() => void visitHistory.fetchNextPage()}
            />
          )}
        </SegmentedTabsContent>
      </SegmentedTabs>
    </section>
  );
}
