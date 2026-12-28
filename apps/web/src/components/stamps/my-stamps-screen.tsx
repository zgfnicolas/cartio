'use client';

import type { RedemptionResponse } from '@cartio/shared';
import { useQueryClient } from '@tanstack/react-query';
import { WalletCards } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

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
import {
  createRedemptionIdempotencyKey,
  isTransientRedemptionError,
} from '@/lib/redemptions/format-redemption';
import {
  pendingRedemptionsQueryKey,
  usePendingRedemptions,
  useRequestRedemption,
} from '@/lib/redemptions/use-redemptions';
import { redemptionPath, routes } from '@/lib/routes';
import { hasReadyReward, sortStampCards } from '@/lib/stamps/format-stamp-dates';
import { stampCardsQueryKey, useStampCards } from '@/lib/stamps/use-stamp-cards';
import { useVisitHistory } from '@/lib/stamps/use-visit-history';

import { StampCard } from './stamp-card';
import { VisitHistoryList } from './visit-history-list';

type StampsTab = 'cards' | 'history';

const staleStateCodes = new Set([
  'pending_redemption_exists',
  'insufficient_stamps',
  'merchant_inactive',
  'reward_inactive',
]);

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

/**
 * Única entrada al flujo "Sumar sello" (#220). En el celular abre Escanear y desde `md` abre Mi QR
 * (en escritorio no hay forma cómoda de escanear): se ve un solo enlace por tamaño.
 */
function AddStampButton({ variant }: { variant: 'default' | 'secondary' }) {
  return (
    <>
      <Button asChild variant={variant} className="md:hidden">
        <Link href={routes.scan}>Sumar sello</Link>
      </Button>
      <Button asChild variant={variant} className="hidden md:inline-flex">
        <Link href={routes.myQr}>Sumar sello</Link>
      </Button>
    </>
  );
}

/** Pantalla privada "Mis sellos" del cliente: cartones por comercio e historial de visitas (HU-08). */
export function MyStampsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const userQuery = useCurrentUser();
  const [activeTab, setActiveTab] = useState<StampsTab>('cards');
  const [requesting, setRequesting] = useState<{ merchantId: string; rewardId: string } | null>(
    null,
  );
  const [redemptionErrors, setRedemptionErrors] = useState<Record<string, string>>({});
  const requestingRef = useRef(false);
  const retryKeyRef = useRef<{ rewardId: string; key: string } | null>(null);

  const profile = userQuery.data;
  // RN-27: solo clientes ven cartones e historial. RN-22: consulta de solo lectura permitida sin
  // verificar email (docs/roles.md); AppShell mantiene visible el aviso de verificación.
  const isCustomer = profile?.role === 'customer';

  const stampCards = useStampCards({ enabled: isCustomer });
  const pendingRedemptions = usePendingRedemptions({ enabled: isCustomer });
  const visitHistory = useVisitHistory({ enabled: isCustomer && activeTab === 'history' });
  const requestRedemption = useRequestRedemption();

  async function handleRedeem(merchantId: string, rewardId: string) {
    // Guarda sincrónica contra doble toque rápido para no consumir dos intentos de RNF-08.
    if (requestingRef.current) return;
    requestingRef.current = true;
    setRequesting({ merchantId, rewardId });
    setRedemptionErrors((previous) => {
      if (!(merchantId in previous)) return previous;
      const next = { ...previous };
      delete next[merchantId];
      return next;
    });

    const idempotencyKey =
      retryKeyRef.current?.rewardId === rewardId
        ? retryKeyRef.current.key
        : createRedemptionIdempotencyKey();
    retryKeyRef.current = { rewardId, key: idempotencyKey };

    try {
      const redemption = await requestRedemption.mutateAsync({
        rewardId,
        idempotencyKey,
      });
      retryKeyRef.current = null;
      router.push(redemptionPath(redemption.id));
    } catch (error) {
      if (!(error instanceof ApiError && isTransientRedemptionError(error))) {
        retryKeyRef.current = null;
      }
      const message =
        error instanceof ApiError ? error.message : errorMessage('internal_error', 500);
      setRedemptionErrors((previous) => ({ ...previous, [merchantId]: message }));
      if (error instanceof ApiError && staleStateCodes.has(error.code)) {
        void queryClient.invalidateQueries({ queryKey: stampCardsQueryKey });
        void queryClient.invalidateQueries({ queryKey: pendingRedemptionsQueryKey });
      }
    } finally {
      requestingRef.current = false;
      setRequesting(null);
    }
  }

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
  const pendingByMerchant = new Map<string, RedemptionResponse>(
    (pendingRedemptions.data?.items ?? []).map((item) => [item.merchant.id, item]),
  );
  // docs/design.md: como máximo un botón primario naranja a la vista entre los cartones listos.
  const firstPrimaryRedeemMerchantId = sortedCards.find(
    (card) =>
      hasReadyReward(card) &&
      !pendingByMerchant.has(card.merchant.id) &&
      card.rewards.every((reward) => reward.stampsNeeded === 0),
  )?.merchant.id;
  const totalStamps = sortedCards.reduce((sum, card) => sum + card.balance, 0);
  const readyCount = sortedCards.filter(
    (card) => card.merchant.active && hasReadyReward(card),
  ).length;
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

      <AddStampButton
        variant={
          activeTab === 'cards' &&
          profile.emailVerified &&
          firstPrimaryRedeemMerchantId !== undefined
            ? 'secondary'
            : 'default'
        }
      />

      {sortedCards.length > 0 && (
        <dl className="grid grid-cols-3 gap-2.5">
          <div className="rounded-md border-2 border-ink bg-paper p-3 text-center shadow-sm">
            <dt className="text-xs font-medium text-ink-muted">Cartones</dt>
            <dd className="font-mono text-xl font-bold text-ink tabular-nums">
              {sortedCards.length}
            </dd>
          </div>
          <div className="rounded-md border-2 border-ink bg-paper p-3 text-center shadow-sm">
            <dt className="text-xs font-medium text-ink-muted">Sellos vigentes</dt>
            <dd className="font-mono text-xl font-bold text-ink tabular-nums">{totalStamps}</dd>
          </div>
          <div
            className={
              readyCount > 0
                ? 'rounded-md border-2 border-ink bg-lime p-3 text-center shadow-sm'
                : 'rounded-md border-2 border-ink bg-sunken p-3 text-center shadow-sm'
            }
          >
            <dt className="text-xs font-medium text-ink">Listas</dt>
            <dd className="font-mono text-xl font-bold text-ink tabular-nums">{readyCount}</dd>
          </div>
        </dl>
      )}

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
            <EmptyState icon={<WalletCards />} title="Tu primer sello te espera">
              Cuando pagues en un comercio de Cartio, pedile a la caja el QR y escanealo. Cada
              visita suma un sello.
            </EmptyState>
          ) : (
            <ul aria-label="Cartones por comercio" className="flex flex-col gap-6">
              {sortedCards.map((card) => (
                <li key={card.merchant.id}>
                  <StampCard
                    card={card}
                    pendingRedemption={pendingByMerchant.get(card.merchant.id)}
                    canRedeem={profile.emailVerified}
                    requestingRewardId={
                      requesting?.merchantId === card.merchant.id ? requesting.rewardId : null
                    }
                    redemptionDisabled={requesting !== null}
                    primaryActionVariant={
                      card.merchant.id === firstPrimaryRedeemMerchantId ? 'default' : 'secondary'
                    }
                    redemptionError={redemptionErrors[card.merchant.id] ?? null}
                    onRedeem={(rewardId) => void handleRedeem(card.merchant.id, rewardId)}
                  />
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
